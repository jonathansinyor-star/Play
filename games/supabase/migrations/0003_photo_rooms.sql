-- The photo and year game in rooms. A room plays one game, chosen when it is opened.

alter table game.room add column kind text not null default 'map' check (kind in ('map', 'photo'));

create table game.photo (
  id int generated always as identity primary key,
  -- Name of the picture file. It says nothing about the answer.
  code text not null unique,
  ratio double precision not null,
  year int not null check (year between 1900 and 2026),
  lat double precision not null,
  lon double precision not null,
  place text not null,
  caption text not null,
  credit text not null,
  license text not null,
  license_url text not null,
  source text not null
);
alter table game.photo enable row level security;

-- In the photo game the time can run out with only a pin, or only a year.
alter table game.guess alter column lat drop not null, alter column lon drop not null,
  add column year int check (year between 1900 and 2026),
  add column year_points int,
  add column place_points int;

create function game.round_time(kind text) returns interval
language sql immutable set search_path = '' as $$
  select case kind when 'photo' then interval '60 seconds' else interval '25 seconds' end
$$;

-- The same rules as src/photo/scoring.ts. tools/rooms.test.mjs compares the two.
create function game.score_photo(g_lat float8, g_lon float8, g_year int, p game.photo,
  out km float8, out year_points int, out place_points int)
language plpgsql immutable set search_path = '' as $$
declare
  d float8;
begin
  place_points := 0;
  -- Checked first, because greatest() and least() skip nulls.
  if g_lat is not null then
    km := game.distance_km(g_lat, g_lon, p.lat, p.lon);
    -- Beyond 30,000 every score is 0, and exp() of much more would fail.
    d := least(30000, greatest(0, km - 0.05) * 16250 / 340);
    place_points := round((5000 * exp(-power(d / 6000, 0.62) - power(d / 3000, 1.5)))::numeric);
  end if;
  year_points := coalesce(round((5000 / (1 + power((g_year - p.year) / 12.0, 2)))::numeric), 0);
end
$$;

-- Until the reveal a round holds only the picture.
create function game.photo_rounds(r game.room) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(case
    when n < r.round or r.phase in ('reveal', 'final') then jsonb_build_object(
      'photo', ph.code, 'ratio', ph.ratio, 'name', ph.place, 'year', ph.year, 'lat', ph.lat, 'lon', ph.lon,
      'caption', ph.caption, 'credit', ph.credit, 'license', ph.license, 'licenseUrl', ph.license_url,
      'source', ph.source,
      'guesses', coalesce((
        select jsonb_agg(jsonb_build_object('seat', p.seat, 'lat', g.lat, 'lon', g.lon, 'year', g.year, 'km', g.km,
          'yearPoints', g.year_points, 'placePoints', g.place_points, 'points', g.points) order by g.points desc, p.seat)
        from game.guess g join game.player p on p.id = g.player_id
        where g.room_id = r.id and g.game = r.game and g.round = n), '[]'))
    else jsonb_build_object('photo', ph.code, 'ratio', ph.ratio) end order by n), '[]')
  from unnest(r.places) with ordinality as t(id, n) join game.photo ph on ph.id = t.id
  where n < r.round or n = r.round and r.phase <> 'countdown'
$$;

create or replace function game.advance(r game.room) returns game.room
language plpgsql set search_path = '' as $$
declare
  present int;
  waiting int;
  picks int[];
begin
  select count(*), count(*) filter (where not p.ready) into present, waiting
  from game.player p where p.room_id = r.id and game.here(p);

  if r.phase in ('lobby', 'final') and present >= 2 and waiting = 0 then
    if r.kind = 'photo' then
      -- One photo from each fifth of the years, in any order, none seen in this room before.
      if (select count(*) from game.photo where not id = any(r.used)) < 5 then
        r.used := '{}';
      end if;
      select array_agg(id order by random()) into picks from (
        select id, row_number() over (partition by part order by random()) as n
        from (select id, ntile(5) over (order by year, id) as part from game.photo where not id = any(r.used)) f) s
      where n = 1;
    else
      -- Two easy places, one medium and two hard, none seen in this room before.
      if (select min(n) from (select count(*) filter (where not id = any(r.used)) - max(case level when 2 then 1 else 2 end) as n
          from game.place group by level) s) < 0 then
        r.used := '{}';
      end if;
      select array_agg(id order by level, n) into picks from (
        select id, level, row_number() over (partition by level order by random()) as n
        from game.place where not id = any(r.used)) s
      where n <= case level when 2 then 1 else 2 end;
    end if;
    delete from game.player where room_id = r.id and gone;
    r.phase := 'countdown';
    r.game := r.game + 1;
    r.round := 1;
    r.places := picks;
    r.used := r.used || picks;
    r.ends_at := now() + interval '3.5 seconds';

  elsif r.phase = 'countdown' and now() >= r.ends_at then
    r.phase := 'guess';
    r.ends_at := now() + game.round_time(r.kind);

  elsif r.phase = 'guess' and (
    -- The extra second lets a pin placed at the last moment arrive.
    now() >= r.ends_at + interval '1 second'
    or present > 0 and not exists (
      select from game.player p where p.room_id = r.id and game.here(p) and not exists (
        select from game.guess g where g.room_id = r.id and g.game = r.game and g.round = r.round
          and g.player_id = p.id and g.locked)))
  then
    if r.kind = 'photo' then
      update game.guess g set locked = true, km = s.km, year_points = s.year_points,
        place_points = s.place_points, points = s.year_points + s.place_points
      from game.guess x
        join game.photo ph on ph.id = r.places[r.round]
        cross join lateral game.score_photo(x.lat, x.lon, x.year, ph) s
      where x.room_id = r.id and x.game = r.game and x.round = r.round
        and (g.room_id, g.game, g.round, g.player_id) = (x.room_id, x.game, x.round, x.player_id);
    else
      update game.guess g set locked = true, km = s.km, percent = s.percent, points = s.points,
        boost = s.boost, boost_for = s.boost_for
      from game.guess x
        join game.place pl on pl.id = r.places[r.round]
        cross join lateral game.score(x.lat, x.lon, pl, r.round) s
      where x.room_id = r.id and x.game = r.game and x.round = r.round
        and (g.room_id, g.game, g.round, g.player_id) = (x.room_id, x.game, x.round, x.player_id);
    end if;
    r.phase := 'reveal';
    r.ends_at := null;

  elsif r.phase = 'reveal' and present > 0 and waiting = 0 then
    if r.round < 5 then
      r.phase := 'guess';
      r.round := r.round + 1;
      r.ends_at := now() + game.round_time(r.kind);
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

create or replace function game.state(r game.room, me game.player) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'code', r.code,
    'kind', r.kind,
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
    'myPin', (select jsonb_build_object('lat', g.lat, 'lon', g.lon, 'year', g.year, 'locked', g.locked) from game.guess g
      where r.phase = 'guess' and g.room_id = r.id and g.game = r.game and g.round = r.round and g.player_id = me.id),
    'rounds', case when r.phase = 'lobby' then '[]'::jsonb when r.kind = 'photo' then game.photo_rounds(r) else coalesce((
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

drop function public.room_create(text);
create function public.room_create(p_name text, p_kind text default 'map') returns jsonb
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
    insert into game.room (code, kind) values (new_code, p_kind) on conflict do nothing;
    exit when found;
  end loop;
  return public.room_join(new_code, p_name);
end
$$;

drop function public.room_pin(text, uuid, int, float8, float8, boolean);
create function public.room_pin(p_code text, p_token uuid, p_round int, p_lat float8, p_lon float8, p_lock boolean,
  p_year int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r game.room;
  me game.player;
begin
  r := game.lock_room(p_code);
  me := game.take_seat(r, p_token);
  if r.kind = 'map' and (p_lat is null or p_lon is null) or (p_lat is null) <> (p_lon is null) then
    perform game.fail('no_pin');
  end if;
  if r.phase = 'guess' and r.round = p_round and now() < r.ends_at + interval '1 second' then
    insert into game.guess as g (room_id, game, round, player_id, lat, lon, year, locked)
    values (r.id, r.game, r.round, me.id, p_lat, p_lon, p_year, p_lock)
    on conflict (room_id, game, round, player_id) do update
      set lat = excluded.lat, lon = excluded.lon, year = excluded.year, locked = excluded.locked where not g.locked;
    if p_lock then perform game.nudge(r.code); end if;
  end if;
  return game.finish(r, me);
end
$$;

revoke all on all functions in schema game from public;
revoke all on function public.room_create, public.room_pin from public;
grant execute on function public.room_create, public.room_pin to anon, authenticated;
