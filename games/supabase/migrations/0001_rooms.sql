-- Rooms for playing the map game with friends.
--
-- Browsers never touch the tables. They call the room_* functions, which keep the clock,
-- hide the answers until the reveal, and score every guess.

create schema if not exists game;
revoke all on schema game from public;

create table game.district (
  key text not null,
  ring polygon not null
);

create table game.place (
  id int generated always as identity primary key,
  level int not null check (level between 1 and 3),
  name text not null unique,
  area text not null,
  lat double precision not null,
  lon double precision not null,
  radius_km double precision not null default 0,
  fact text not null
);

create table game.room (
  id bigint generated always as identity primary key,
  code text not null unique,
  phase text not null default 'lobby' check (phase in ('lobby', 'countdown', 'guess', 'reveal', 'final')),
  game int not null default 0,
  round int not null default 0,
  places int[] not null default '{}',
  used int[] not null default '{}',
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  active_at timestamptz not null default now()
);

create table game.player (
  id bigint generated always as identity primary key,
  room_id bigint not null references game.room on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  seat int not null check (seat between 1 and 8),
  name text not null check (char_length(name) between 1 and 16),
  -- First game this player takes part in.
  since_game int not null,
  ready boolean not null default false,
  gone boolean not null default false,
  seen_at timestamptz not null default now(),
  said_at timestamptz,
  unique (room_id, seat)
);

create table game.guess (
  room_id bigint not null references game.room on delete cascade,
  game int not null,
  round int not null,
  player_id bigint not null references game.player on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  locked boolean not null default false,
  km double precision,
  percent int,
  points int,
  boost int,
  boost_for text,
  primary key (room_id, game, round, player_id)
);

create table game.message (
  id bigint generated always as identity primary key,
  room_id bigint not null references game.room on delete cascade,
  seat int not null,
  name text not null,
  body text not null check (char_length(body) between 1 and 200),
  sent_at timestamptz not null default now()
);
create index on game.message (room_id, id);
create index on game.guess (player_id);
create index on game.room (active_at);

alter table game.district enable row level security;
alter table game.place enable row level security;
alter table game.room enable row level security;
alter table game.player enable row level security;
alter table game.guess enable row level security;
alter table game.message enable row level security;

-- Scoring: the same rules as src/map/scoring.ts. tools/rooms.test.mjs compares the two.

create function game.distance_km(lat1 float8, lon1 float8, lat2 float8, lon2 float8) returns float8
language sql immutable set search_path = '' as $$
  select 2 * 6371 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2))))
$$;

create function game.district_at(lat float8, lon float8) returns text
language sql stable set search_path = '' as $$
  select d.key from game.district d where d.ring operator(pg_catalog.@>) pg_catalog.point(lon, lat) limit 1
$$;

create function game.region_at(lat float8, lon float8) returns text
language sql stable set search_path = '' as $$
  select case when game.district_at(lat, lon) is null then null
    when lat >= 32.4 then 'north' when lat >= 31.6 then 'center' else 'south' end
$$;

create function game.score(g_lat float8, g_lon float8, p game.place, round int,
  out km float8, out percent int, out points int, out boost int, out boost_for text)
language plpgsql stable set search_path = '' as $$
declare
  base float8;
  floor_points float8 := 0;
begin
  km := greatest(0, game.distance_km(g_lat, g_lon, p.lat, p.lon) - p.radius_km);
  base := case when km >= 350 then 0 when km >= 340 then 1 else 100 * exp(-3.5 * km / 340) end;
  if game.district_at(g_lat, g_lon) = game.district_at(p.lat, p.lon) then
    boost_for := 'district'; floor_points := 25;
  elsif game.region_at(g_lat, g_lon) = game.region_at(p.lat, p.lon) then
    boost_for := 'region'; floor_points := 10;
  end if;
  percent := round((case when floor_points = 0 then base
    else greatest(base, least(80, floor_points + base * (100 - floor_points) / 100)) end)::numeric);
  boost := percent - round(base::numeric);
  if boost <= 0 then boost_for := null; end if;
  points := percent * (array[1, 1, 2, 3, 3])[round];
end
$$;

-- Tells the browsers in a room to ask for its state again. The message itself holds nothing.
create function game.nudge(code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    execute 'select realtime.send($1, $2, $3, false)' using '{}'::jsonb, 'changed', 'room:' || code;
  end if;
exception when others then
  null; -- Players also ask on their own every few seconds.
end
$$;

create function game.here(p game.player) returns boolean
language sql stable set search_path = '' as $$
  select not p.gone and p.seen_at > now() - interval '45 seconds'
$$;

-- Moves the room on when everyone is ready or the clock has run out. The room row must be locked.
create function game.advance(r game.room) returns game.room
language plpgsql set search_path = '' as $$
declare
  present int;
  waiting int;
  picks int[];
begin
  select count(*), count(*) filter (where not p.ready) into present, waiting
  from game.player p where p.room_id = r.id and game.here(p);

  if r.phase in ('lobby', 'final') and present >= 2 and waiting = 0 then
    -- Two easy places, one medium and two hard, none seen in this room before.
    if (select min(n) from (select count(*) filter (where not id = any(r.used)) - max(case level when 2 then 1 else 2 end) as n
        from game.place group by level) s) < 0 then
      r.used := '{}';
    end if;
    select array_agg(id order by level, n) into picks from (
      select id, level, row_number() over (partition by level order by random()) as n
      from game.place where not id = any(r.used)) s
    where n <= case level when 2 then 1 else 2 end;
    delete from game.player where room_id = r.id and gone;
    r.phase := 'countdown';
    r.game := r.game + 1;
    r.round := 1;
    r.places := picks;
    r.used := r.used || picks;
    r.ends_at := now() + interval '3.5 seconds';

  elsif r.phase = 'countdown' and now() >= r.ends_at then
    r.phase := 'guess';
    r.ends_at := now() + interval '25 seconds';

  elsif r.phase = 'guess' and (
    -- The extra second lets a pin placed at the last moment arrive.
    now() >= r.ends_at + interval '1 second'
    or present > 0 and not exists (
      select from game.player p where p.room_id = r.id and game.here(p) and not exists (
        select from game.guess g where g.room_id = r.id and g.game = r.game and g.round = r.round
          and g.player_id = p.id and g.locked)))
  then
    update game.guess g set locked = true, km = s.km, percent = s.percent, points = s.points,
      boost = s.boost, boost_for = s.boost_for
    from game.guess x
      join game.place pl on pl.id = r.places[r.round]
      cross join lateral game.score(x.lat, x.lon, pl, r.round) s
    where x.room_id = r.id and x.game = r.game and x.round = r.round
      and (g.room_id, g.game, g.round, g.player_id) = (x.room_id, x.game, x.round, x.player_id);
    r.phase := 'reveal';
    r.ends_at := null;

  elsif r.phase = 'reveal' and present > 0 and waiting = 0 then
    if r.round < 5 then
      r.phase := 'guess';
      r.round := r.round + 1;
      r.ends_at := now() + interval '25 seconds';
    else
      r.phase := 'final';
    end if;

  else
    return r;
  end if;

  update game.player set ready = false where room_id = r.id;
  update game.room set phase = r.phase, game = r.game, round = r.round, places = r.places, used = r.used,
    ends_at = r.ends_at, active_at = now() where id = r.id;
  perform game.nudge(r.code);
  return r;
end
$$;

-- What one player may see. Answers and other people's pins stay out until the reveal.
create function game.state(r game.room, me game.player) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'code', r.code,
    'phase', r.phase,
    'game', r.game,
    'round', r.round,
    'msLeft', case when r.ends_at is null then null
      else greatest(0, round(extract(epoch from r.ends_at - now()) * 1000)) end,
    'mySeat', me.seat,
    'players', (
      select jsonb_agg(jsonb_build_object(
        'seat', p.seat, 'name', p.name, 'playing', p.since_game <= r.game, 'ready', p.ready, 'here', game.here(p),
        'locked', exists (select from game.guess g where g.room_id = r.id and g.game = r.game
          and g.round = r.round and g.player_id = p.id and g.locked),
        'total', coalesce((select sum(g.points) from game.guess g where g.room_id = r.id and g.game = r.game
          and g.player_id = p.id), 0)) order by p.seat)
      from game.player p where p.room_id = r.id and (not p.gone or r.phase in ('guess', 'reveal', 'final')
        and exists (select from game.guess g where g.room_id = r.id and g.game = r.game and g.player_id = p.id))),
    'myPin', (select jsonb_build_object('lat', g.lat, 'lon', g.lon, 'locked', g.locked) from game.guess g
      where r.phase = 'guess' and g.room_id = r.id and g.game = r.game and g.round = r.round and g.player_id = me.id),
    'rounds', case when r.phase = 'lobby' then '[]'::jsonb else coalesce((
      select jsonb_agg(case
        when n < r.round or r.phase in ('reveal', 'final') then jsonb_build_object(
          'name', pl.name, 'area', pl.area, 'lat', pl.lat, 'lon', pl.lon, 'fact', pl.fact,
          'guesses', coalesce((
            select jsonb_agg(jsonb_build_object('seat', p.seat, 'lat', g.lat, 'lon', g.lon, 'km', g.km,
              'percent', g.percent, 'points', g.points, 'boost', g.boost, 'boostFor', g.boost_for) order by g.percent desc, g.km)
            from game.guess g join game.player p on p.id = g.player_id
            where g.room_id = r.id and g.game = r.game and g.round = n), '[]'))
        else jsonb_build_object('name', pl.name, 'area', pl.area) end order by n)
      from unnest(r.places) with ordinality as t(id, n) join game.place pl on pl.id = t.id
      where n < r.round or n = r.round and r.phase <> 'countdown'), '[]') end,
    'messages', (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'seat', m.seat, 'name', m.name, 'body', m.body) order by m.id), '[]')
      from (select * from game.message where room_id = r.id order by id desc limit 40) m)
  )
$$;

create function game.fail(reason text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%', reason using errcode = 'P0001';
end
$$;

create function game.lock_room(p_code text) returns game.room
language plpgsql set search_path = '' as $$
declare
  r game.room;
begin
  select * into r from game.room where code = upper(p_code) for update;
  if r.id is null then perform game.fail('no_room'); end if;
  return r;
end
$$;

-- Finds the player and marks them as here. Lock the room first.
create function game.take_seat(r game.room, p_token uuid) returns game.player
language plpgsql set search_path = '' as $$
declare
  me game.player;
begin
  update game.player set seen_at = now(), gone = false where room_id = r.id and token = p_token returning * into me;
  if me.id is null then perform game.fail('no_seat'); end if;
  return me;
end
$$;

create function game.finish(r game.room, me game.player) returns jsonb
language plpgsql set search_path = '' as $$
begin
  r := game.advance(r);
  return game.state(r, me);
end
$$;

create function game.clean_name(name text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  name := left(btrim(regexp_replace(coalesce(name, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 16);
  if name = '' then perform game.fail('no_name'); end if;
  return name;
end
$$;

-- Functions for the browser.

create function public.room_join(p_code text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r game.room;
  me game.player;
  free int;
begin
  p_name := game.clean_name(p_name);
  r := game.lock_room(p_code);
  if r.phase not in ('lobby', 'final') then perform game.fail('playing'); end if;
  if r.phase = 'lobby' then
    delete from game.player p where p.room_id = r.id and not game.here(p);
  end if;
  select min(n) into free from generate_series(1, 8) n
  where not exists (select from game.player where room_id = r.id and seat = n);
  if free is null then perform game.fail('full'); end if;
  insert into game.player (room_id, seat, name, since_game) values (r.id, free, p_name, r.game + 1) returning * into me;
  update game.room set active_at = now() where id = r.id;
  perform game.nudge(r.code);
  return jsonb_build_object('token', me.token, 'state', game.state(r, me));
end
$$;

create function public.room_create(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  new_code text;
begin
  p_name := game.clean_name(p_name);
  delete from game.room where active_at < now() - interval '1 day';
  loop
    -- No letters or digits that look alike.
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
      into new_code from generate_series(1, 5);
    insert into game.room (code) values (new_code) on conflict do nothing;
    exit when found;
  end loop;
  return public.room_join(new_code, p_name);
end
$$;

create function public.room_state(p_code text, p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r game.room;
  me game.player;
begin
  r := game.lock_room(p_code);
  me := game.take_seat(r, p_token);
  return game.finish(r, me);
end
$$;

create function public.room_ready(p_code text, p_token uuid, p_ready boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r game.room;
  me game.player;
begin
  r := game.lock_room(p_code);
  me := game.take_seat(r, p_token);
  if r.phase in ('lobby', 'reveal', 'final') and me.ready <> p_ready then
    update game.player set ready = p_ready where id = me.id returning * into me;
    perform game.nudge(r.code);
  end if;
  return game.finish(r, me);
end
$$;

create function public.room_pin(p_code text, p_token uuid, p_round int, p_lat float8, p_lon float8, p_lock boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r game.room;
  me game.player;
begin
  r := game.lock_room(p_code);
  me := game.take_seat(r, p_token);
  if r.phase = 'guess' and r.round = p_round and now() < r.ends_at + interval '1 second' then
    insert into game.guess as g (room_id, game, round, player_id, lat, lon, locked)
    values (r.id, r.game, r.round, me.id, p_lat, p_lon, p_lock)
    on conflict (room_id, game, round, player_id) do update
      set lat = excluded.lat, lon = excluded.lon, locked = excluded.locked where not g.locked;
    if p_lock then perform game.nudge(r.code); end if;
  end if;
  return game.finish(r, me);
end
$$;

create function public.room_say(p_code text, p_token uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r game.room;
  me game.player;
begin
  r := game.lock_room(p_code);
  me := game.take_seat(r, p_token);
  p_body := left(btrim(regexp_replace(coalesce(p_body, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 200);
  if p_body <> '' then
    if me.said_at > now() - interval '700 milliseconds' then perform game.fail('too_fast'); end if;
    update game.player set said_at = now() where id = me.id;
    insert into game.message (room_id, seat, name, body) values (r.id, me.seat, me.name, p_body);
    perform game.nudge(r.code);
  end if;
  return game.finish(r, me);
end
$$;

create function public.room_leave(p_code text, p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r game.room;
  me game.player;
begin
  r := game.lock_room(p_code);
  me := game.take_seat(r, p_token);
  if r.phase = 'lobby' then
    delete from game.player where id = me.id;
  else
    update game.player set gone = true, ready = false where id = me.id;
  end if;
  perform game.advance(r);
  perform game.nudge(r.code);
end
$$;

revoke all on all functions in schema game from public;
revoke all on function public.room_join, public.room_create, public.room_state, public.room_ready,
  public.room_pin, public.room_say, public.room_leave from public;
grant execute on function public.room_join, public.room_create, public.room_state, public.room_ready,
  public.room_pin, public.room_say, public.room_leave to anon, authenticated;
