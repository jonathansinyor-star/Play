-- The golf game in rooms, for up to four players. Everyone plays the hole at their own pace.
--
-- Unlike the other games, the browser reads the answer and works out the shot: the questions are in the page
-- anyway, for the daily game. The server keeps the shots, their order, and when a hole is over.

alter table game.room drop constraint room_kind_check,
  add constraint room_kind_check check (kind in ('map', 'photo', 'golf'));

create table game.shot (
  room_id bigint not null references game.room on delete cascade,
  game int not null,
  round int not null,
  player_id bigint not null references game.player on delete cascade,
  n int not null,
  -- Empty when the clock ran out.
  answer text not null check (char_length(answer) <= 60),
  tier int not null check (tier between -1 and 4),
  yards int not null check (yards between 0 and 400),
  start_at int not null check (start_at between -60 and 800),
  end_at int not null check (end_at between -400 and 1200),
  outcome text not null check (outcome in ('holed', 'green', 'short', 'long', 'water', 'out', 'clock')),
  primary key (room_id, game, round, player_id, n)
);
create index on game.shot (player_id);
alter table game.shot enable row level security;

create function game.seats(kind text) returns int
language sql immutable set search_path = '' as $$
  select case kind when 'golf' then 4 else 8 end
$$;

-- The same rules as holeScore() in src/golf/rules.ts: holed, or three strokes over par.
create function game.hole_done(r game.room, p game.player) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(bool_or(s.outcome = 'holed')
    or sum(case when s.outcome in ('water', 'out') then 2 else 1 end) >= (array[4, 3, 5, 4, 4])[r.round] + 3, false)
  from game.shot s
  where s.room_id = r.id and s.game = r.game and s.round = r.round and s.player_id = p.id
$$;

alter function game.advance(game.room) rename to advance_rounds;
create function game.advance_golf(r game.room) returns game.room
language plpgsql set search_path = '' as $$
declare
  present int;
  waiting int;
begin
  select count(*), count(*) filter (where not p.ready) into present, waiting
  from game.player p where p.room_id = r.id and game.here(p);

  if r.phase in ('lobby', 'final') and present >= 2 and waiting = 0 then
    delete from game.player where room_id = r.id and gone;
    r.phase := 'countdown';
    r.game := r.game + 1;
    r.round := 1;
    r.ends_at := now() + interval '3.5 seconds';
  elsif r.phase = 'countdown' and now() >= r.ends_at then
    r.phase := 'guess';
    r.ends_at := null;
  elsif r.phase = 'guess' and present > 0 and not exists (
    select from game.player p where p.room_id = r.id and game.here(p) and not game.hole_done(r, p))
  then
    r.phase := 'reveal';
  elsif r.phase = 'reveal' and present > 0 and waiting = 0 then
    if r.round < 5 then
      r.phase := 'guess';
      r.round := r.round + 1;
    else
      r.phase := 'final';
    end if;
  else
    return r;
  end if;

  update game.player set ready = false where room_id = r.id;
  update game.room set phase = r.phase, game = r.game, round = r.round, ends_at = r.ends_at, active_at = now()
  where id = r.id;
  perform game.nudge(r.code);
  return r;
end
$$;
create function game.advance(r game.room) returns game.room
language plpgsql set search_path = '' as $$
begin
  if r.kind = 'golf' then return game.advance_golf(r); end if;
  return game.advance_rounds(r);
end
$$;

alter function game.state(game.room, game.player) rename to state_rounds;
create function game.state(r game.room, me game.player) returns jsonb
language sql stable set search_path = '' as $$
  select game.state_rounds(r, me) || case when r.kind <> 'golf' then '{}'::jsonb else jsonb_build_object(
    'players', (
      select jsonb_agg(jsonb_build_object(
        'seat', p.seat, 'name', p.name, 'playing', p.since_game <= r.game, 'ready', p.ready, 'here', game.here(p),
        'locked', game.hole_done(r, p), 'total', 0) order by p.seat)
      from game.player p where p.room_id = r.id and (not p.gone or r.phase in ('guess', 'reveal', 'final')
        and exists (select from game.shot s where s.room_id = r.id and s.game = r.game and s.player_id = p.id))),
    'shots', (
      select coalesce(jsonb_agg(jsonb_build_object('seat', p.seat, 'round', s.round, 'answer', s.answer, 'tier', s.tier,
        'yards', s.yards, 'from', s.start_at, 'to', s.end_at, 'outcome', s.outcome) order by s.round, p.seat, s.n), '[]')
      from game.shot s join game.player p on p.id = s.player_id
      where r.phase <> 'lobby' and s.room_id = r.id and s.game = r.game)) end
$$;

create or replace function public.room_join(p_code text, p_name text) returns jsonb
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
  select min(n) into free from generate_series(1, game.seats(r.kind)) n
  where not exists (select from game.player where room_id = r.id and seat = n);
  if free is null then perform game.fail('full'); end if;
  insert into game.player (room_id, seat, name, since_game) values (r.id, free, p_name, r.game + 1) returning * into me;
  update game.room set active_at = now() where id = r.id;
  perform game.nudge(r.code);
  return jsonb_build_object('token', me.token, 'state', game.state(r, me));
end
$$;

-- p_n is the number of the shot on this hole. A shot that was sent twice is kept once.
create function public.room_shot(p_code text, p_token uuid, p_round int, p_n int, p_shot jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r game.room;
  me game.player;
begin
  r := game.lock_room(p_code);
  me := game.take_seat(r, p_token);
  if r.kind = 'golf' and r.phase = 'guess' and r.round = p_round and me.since_game <= r.game and not game.hole_done(r, me)
    and p_n = 1 + (select count(*) from game.shot s
      where s.room_id = r.id and s.game = r.game and s.round = r.round and s.player_id = me.id)
  then
    insert into game.shot (room_id, game, round, player_id, n, answer, tier, yards, start_at, end_at, outcome)
    values (r.id, r.game, r.round, me.id, p_n, p_shot ->> 'answer', (p_shot ->> 'tier')::int, (p_shot ->> 'yards')::int,
      (p_shot ->> 'from')::int, (p_shot ->> 'to')::int, p_shot ->> 'outcome');
    perform game.nudge(r.code);
  end if;
  return game.finish(r, me);
end
$$;

revoke all on all functions in schema game from public;
revoke all on function public.room_shot from public;
grant execute on function public.room_shot to anon, authenticated;
