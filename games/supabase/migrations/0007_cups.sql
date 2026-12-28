-- A cup is a daily competition between friends. Everyone plays the daily games in their own time, and the
-- results add up in one table. Whoever has the link can see the table and join it.

create table game.cup (
  id bigint generated always as identity primary key,
  code text not null unique,
  name text not null,
  active_at timestamptz not null default now()
);
create table game.member (
  id bigint generated always as identity primary key,
  cup_id bigint not null references game.cup on delete cascade,
  token uuid not null default gen_random_uuid(),
  name text not null,
  unique (cup_id, token)
);
create table game.result (
  member_id bigint not null references game.member on delete cascade,
  kind text not null,
  day int not null,
  total int not null,
  primary key (member_id, kind, day)
);
alter table game.cup enable row level security;
alter table game.member enable row level security;
alter table game.result enable row level security;

-- The same number as dayNumber in src/core/daily.ts.
create function game.today() returns int
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Jerusalem')::date - date '2026-12-27' + 1
$$;

create function game.find_cup(p_code text) returns game.cup
language plpgsql set search_path = '' as $$
declare
  c game.cup;
begin
  update game.cup set active_at = now() where code = upper(p_code) returning * into c;
  if c.id is null then perform game.fail('no_room'); end if;
  return c;
end
$$;

-- In each game, each day: one point for playing and one for every friend with a worse result.
create function game.cup_table(c game.cup, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  with scored as (
    select m.id, r.kind, r.day, r.total,
      rank() over (partition by r.kind, r.day order by case when r.kind = 'golf' then -r.total else r.total end) as points
    from game.member m join game.result r on r.member_id = m.id
    where m.cup_id = c.id
  ), sums as (
    select id, sum(points) as total,
      sum(points) filter (where day > game.today() - 1 - extract(dow from now() at time zone 'Asia/Jerusalem')::int) as week,
      count(distinct day) as days,
      jsonb_agg(jsonb_build_object('kind', kind, 'day', day, 'total', total, 'points', points))
        filter (where day >= game.today() - 1) as recent
    from scored group by id
  )
  select jsonb_build_object('code', c.code, 'name', c.name, 'today', game.today(),
    'members', coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'name', m.name, 'me', coalesce(m.token = p_token, false), 'total', coalesce(s.total, 0),
      'week', coalesce(s.week, 0), 'days', coalesce(s.days, 0), 'recent', coalesce(s.recent, '[]')) order by m.id)
      filter (where m.id is not null), '[]'))
  from (select 1) one left join game.member m on m.cup_id = c.id left join sums s on s.id = m.id
$$;

create function public.cup_state(p_code text, p_token uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return game.cup_table(game.find_cup(p_code), p_token);
end
$$;

create function public.cup_join(p_code text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c game.cup;
  me game.member;
begin
  p_name := game.clean_name(p_name);
  c := game.find_cup(p_code);
  if (select count(*) from game.member where cup_id = c.id) >= 50 then perform game.fail('full'); end if;
  insert into game.member (cup_id, name) values (c.id, p_name) returning * into me;
  return jsonb_build_object('token', me.token, 'state', game.cup_table(c, me.token));
end
$$;

create function public.cup_create(p_title text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  new_code text;
begin
  p_name := game.clean_name(p_name);
  p_title := left(btrim(regexp_replace(coalesce(p_title, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 30);
  delete from game.cup where active_at < now() - interval '90 days';
  loop
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
      into new_code from generate_series(1, 8);
    insert into game.cup (code, name) values (new_code, p_title) on conflict do nothing;
    exit when found;
  end loop;
  return public.cup_join(new_code, p_name);
end
$$;

-- Keeps the first result of each daily game. Only today and the two days before it are taken, so that a
-- result can still arrive after a day without internet.
create function public.cup_send(p_code text, p_token uuid, p_results jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c game.cup;
  me bigint;
begin
  c := game.find_cup(p_code);
  select id into me from game.member where cup_id = c.id and token = p_token;
  if me is null then perform game.fail('no_seat'); end if;
  insert into game.result (member_id, kind, day, total)
  select me, x.kind, x.day, x.total
  from jsonb_to_recordset(p_results) as x(kind text, day int, total int)
  where x.day between game.today() - 2 and game.today()
    and case x.kind when 'map' then x.total between 0 and 1000 when 'photo' then x.total between 0 and 50000
      when 'golf' then x.total between 5 and 60 else false end
  on conflict do nothing;
  return game.cup_table(c, p_token);
end
$$;

create function public.cup_leave(p_code text, p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c game.cup;
begin
  c := game.find_cup(p_code);
  delete from game.member where cup_id = c.id and token = p_token;
  delete from game.cup where id = c.id and not exists (select from game.member where cup_id = c.id);
end
$$;

revoke all on all functions in schema game from public;
revoke all on function public.cup_state, public.cup_join, public.cup_create, public.cup_send, public.cup_leave from public;
grant execute on function public.cup_state, public.cup_join, public.cup_create, public.cup_send, public.cup_leave
  to anon, authenticated;
