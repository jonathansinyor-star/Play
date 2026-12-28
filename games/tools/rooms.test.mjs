// Runs the rooms against a throwaway Postgres: npm run test:rooms
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
import { startServer } from './local-server.mjs'

const PLACES = JSON.parse(readFileSync(new URL('../supabase/places.json', import.meta.url), 'utf8'))
const PHOTOS = JSON.parse(readFileSync(new URL('../supabase/photos.json', import.meta.url), 'utf8'))
let server
let vite
before(async () => {
  server = await startServer({ port: 54331, dbPort: 54339 })
  vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
})
after(async () => {
  await vite?.close()
  await server?.stop()
})

const as = (player, name, args = {}) => server.rpc(`room_${name}`, { p_code: player.code, p_token: player.token, ...args })
async function room(...names) {
  return open('map', ...names)
}
async function open(kind, ...names) {
  const first = await server.rpc('room_create', { p_name: names[0], p_kind: kind })
  const code = first.state.code
  const players = [{ code, token: first.token }]
  for (const name of names.slice(1)) players.push({ code, token: (await server.rpc('room_join', { p_code: code, p_name: name })).token })
  return players
}
const ready = (player) => as(player, 'ready', { p_ready: true })
const pin = (player, round, at, lock = true) => as(player, 'pin', { p_round: round, p_lat: at.lat, p_lon: at.lon, p_lock: lock })
const pass = (player, seconds) =>
  server.admin.query(`update game.room set ends_at = ends_at - make_interval(secs => $2) where code = $1`, [player.code, seconds])
const vanish = (player) => server.admin.query(`update game.player set seen_at = now() - interval '46 seconds' where token = $1`, [player.token])
async function start(...players) {
  for (const player of players) await ready(player)
  await pass(players[0], 4)
  return as(players[0], 'state')
}

test('a full game: five hidden places, scores on the server, and another game', async () => {
  const [a, b] = await room('נועה', 'איתי')
  let state = await ready(a)
  assert.equal(state.phase, 'lobby')
  state = await ready(b)
  assert.equal(state.phase, 'countdown')
  assert.deepEqual(state.rounds, [], 'nothing about the places before the start')
  await pass(a, 4)
  const seen = []
  for (let round = 1; round <= 5; round++) {
    state = await as(a, 'state')
    assert.equal(state.phase, 'guess')
    assert.equal(state.round, round)
    const hidden = state.rounds.at(-1)
    assert.deepEqual(Object.keys(hidden).sort(), ['area', 'name'], 'the answer stays on the server')
    const place = PLACES.find((p) => p.name === hidden.name)
    assert.equal(place.level, [1, 1, 2, 3, 3][round - 1])
    seen.push(place.name)
    state = await pin(a, round, place)
    assert.equal(state.phase, 'guess')
    const other = await as(b, 'state')
    assert.equal(other.players[0].locked, true)
    assert.ok(!JSON.stringify(other).includes(String(place.lat)), 'the other pin is hidden')
    state = await pin(b, round, { lat: 29.55, lon: 34.95 })
    assert.equal(state.phase, 'reveal')
    assert.equal(state.rounds.at(-1).guesses[0].percent, 100)
    await ready(a)
    state = await ready(b)
  }
  assert.equal(new Set(seen).size, 5)
  assert.equal(state.phase, 'final')
  assert.equal(state.players[0].total, 1000)
  assert.equal(state.rounds.length, 5)
  state = await start(a, b)
  assert.equal(state.game, 2)
  assert.equal(state.players[0].total, 0)
  assert.ok(!seen.includes(state.rounds[0].name), 'no place comes back')
})

test('when time runs out a placed pin counts, and no pin scores 0', async () => {
  const [a, b] = await room('א', 'ב')
  const { rounds } = await start(a, b)
  await pin(a, 1, PLACES.find((p) => p.name === rounds[0].name), false)
  await pass(a, 25.5)
  assert.equal((await as(a, 'state')).phase, 'guess', 'one second for late pins')
  await pass(a, 1)
  const state = await as(a, 'state')
  assert.equal(state.phase, 'reveal')
  assert.deepEqual(state.players.map((p) => p.total), [100, 0])
})

test('a locked pin cannot move, and a late pin is ignored', async () => {
  const [a, b] = await room('א', 'ב')
  await start(a, b)
  await pin(a, 1, { lat: 32, lon: 35 })
  const { myPin } = await pin(a, 1, { lat: 31, lon: 35 })
  assert.equal(myPin.lat, 32)
  await pin(b, 1, { lat: 32, lon: 35 })
  const state = await pin(b, 1, { lat: 31, lon: 35 })
  assert.equal(state.phase, 'reveal')
  assert.ok(state.rounds[0].guesses.every((g) => g.lat === 32))
})

test('someone away for 45 seconds does not hold the others, and can come back', async () => {
  const [a, b, c] = await room('א', 'ב', 'ג')
  await start(a, b, c)
  await vanish(c)
  await pin(a, 1, { lat: 32, lon: 35 })
  assert.equal((await pin(b, 1, { lat: 32, lon: 35 })).phase, 'reveal')
  await ready(a)
  assert.equal((await ready(b)).round, 2)
  const back = await as(c, 'state')
  assert.equal(back.mySeat, 3)
  assert.equal(back.players[2].here, true)
})

test('leaving lets the others go on', async () => {
  const [a, b, c] = await room('א', 'ב', 'ג')
  await start(a, b, c)
  await pin(a, 1, { lat: 32, lon: 35 })
  await pin(b, 1, { lat: 32, lon: 35 })
  await as(c, 'leave')
  assert.equal((await as(a, 'state')).phase, 'reveal')
})

test('seats, names, chat and strangers', async () => {
  const [a, ...rest] = await room('1', '2', '3', '4', '5', '6', '7', '8')
  await assert.rejects(server.rpc('room_join', { p_code: a.code, p_name: '9' }), /full/)
  await as(rest[0], 'leave')
  await server.rpc('room_join', { p_code: a.code.toLowerCase(), p_name: '  שם   ארוך מאוד מאוד מאוד  ' })
  const state = await as(a, 'say', { p_body: ' שלום \n לכולם ' })
  assert.equal(state.players[1].name, 'שם ארוך מאוד מאו')
  assert.equal(state.messages.at(-1).body, 'שלום לכולם')
  await assert.rejects(as(a, 'say', { p_body: 'שוב' }), /too_fast/)
  await assert.rejects(server.rpc('room_join', { p_code: 'ZZZZZ', p_name: 'א' }), /no_room/)
  await assert.rejects(server.rpc('room_create', { p_name: '  ' }), /no_name/)
  await assert.rejects(as({ code: a.code, token: crypto.randomUUID() }, 'state'), /no_seat/)
  const [x, y] = await room('א', 'ב')
  await start(x, y)
  await assert.rejects(server.rpc('room_join', { p_code: x.code, p_name: 'ג' }), /playing/)
})

test('browsers cannot read the tables or the inner functions', async () => {
  for (const sql of ['select * from game.place', 'select * from game.player', "select game.district_at(32, 35)"])
    await assert.rejects(server.anon.query(sql), /permission denied/)
})

test('the server scores like the daily game', async () => {
  const { scoreGuess } = await vite.ssrLoadModule('/src/map/scoring.ts')
  const { rows: places } = await server.admin.query('select * from game.place order by id')
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 600; i++) {
    const place = places[i % places.length]
    const guess = { lat: 29 + random() * 5, lon: 33.8 + random() * 2.4 }
    const round = i % 5
    const { rows } = await server.admin.query(
      'select s.* from game.place p, game.score($1, $2, p, $3) s where p.id = $4',
      [guess.lat, guess.lon, round + 1, place.id],
    )
    const mine = scoreGuess(guess, place, round)
    assert.deepEqual([rows[0].percent, rows[0].points, rows[0].boost, rows[0].boost_for], [mine.percent, mine.points, mine.boost, mine.boostFor], JSON.stringify({ guess, place }))
  }
})

const guess = (player, round, { lat = null, lon = null, year = null }, lock = true) =>
  as(player, 'pin', { p_round: round, p_lat: lat, p_lon: lon, p_year: year, p_lock: lock })

test('photo room: five hidden photos, 60 seconds, years and places scored', async () => {
  const [a, b] = await open('photo', 'נועה', 'איתי')
  let state = await start(a, b)
  assert.equal(state.kind, 'photo')
  assert.ok(state.msLeft > 55_000 && state.msLeft <= 60_000)
  const seen = new Set()
  for (let round = 1; round <= 5; round++) {
    const hidden = state.rounds.at(-1)
    assert.deepEqual(Object.keys(hidden).sort(), ['photo', 'ratio'], 'only the picture is sent')
    const photo = PHOTOS.find((p) => p.id === hidden.photo)
    seen.add(photo.id)
    await guess(a, round, photo)
    state = await guess(b, round, { lat: photo.lat, lon: photo.lon, year: photo.year > 1950 ? photo.year - 10 : photo.year + 10 })
    assert.equal(state.phase, 'reveal')
    assert.deepEqual(state.rounds.at(-1).guesses.map((g) => [g.yearPoints, g.placePoints]), [[5000, 5000], [2951, 5000]])
    assert.equal(state.rounds.at(-1).credit, photo.credit)
    await ready(a)
    state = await ready(b)
  }
  assert.equal(seen.size, 5)
  assert.equal(state.phase, 'final')
  assert.deepEqual(state.players.map((p) => p.total), [50_000, 39_755])
})

test('photo room: when time runs out, a pin or a year alone still counts', async () => {
  const [a, b, c] = await open('photo', 'א', 'ב', 'ג')
  const { rounds } = await start(a, b, c)
  const photo = PHOTOS.find((p) => p.id === rounds[0].photo)
  await guess(a, 1, { lat: photo.lat, lon: photo.lon }, false)
  await guess(b, 1, { year: photo.year }, false)
  await pass(a, 61.5)
  const state = await as(a, 'state')
  assert.equal(state.phase, 'reveal')
  assert.deepEqual(state.players.map((p) => p.total), [5000, 5000, 0])
  assert.equal(state.rounds[0].guesses.find((g) => g.seat === 2).km, null)
  await assert.rejects(guess(a, 1, { lat: 32 }), /no_pin/)
  await ready(a), await ready(b), await ready(c)
  await guess(a, 2, { lat: -80, lon: -170, year: 1900 })
  await guess(b, 2, {})
  assert.equal((await guess(c, 2, {})).phase, 'reveal', 'a pin on the other side of the world breaks nothing')
})

test('the server scores photos like the daily game', async () => {
  const { scorePhoto } = await vite.ssrLoadModule('/src/photo/scoring.ts')
  let seed = 11
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 300; i++) {
    const photo = PHOTOS[i % PHOTOS.length]
    const at = { lat: 29.5 + random() * 4, lon: 34.2 + random() * 1.7, year: 1900 + Math.floor(random() * 127) }
    const { rows } = await server.admin.query(
      'select s.* from game.photo p, game.score_photo($1, $2, $3, p) s where p.code = $4',
      [at.lat, at.lon, at.year, photo.id],
    )
    const mine = scorePhoto(at, photo)
    assert.deepEqual([rows[0].year_points, rows[0].place_points], [mine.yearPoints, mine.placePoints])
  }
})

const HOLED = { answer: 'תשובה', tier: 4, yards: 280, from: 0, to: 280, outcome: 'holed' }
const LATE = { answer: '', tier: -1, yards: 0, from: 0, to: 0, outcome: 'clock' }
const shoot = (player, round, n, shot) => as(player, 'shot', { p_round: round, p_n: n, p_shot: shot })

test('golf room: four seats, own pace, five holes and another game', async () => {
  const [a, b, c, d] = await open('golf', 'א', 'ב', 'ג', 'ד')
  await assert.rejects(server.rpc('room_join', { p_code: a.code, p_name: 'ה' }), /full/)
  await as(c, 'leave')
  await as(d, 'leave')
  let state = await start(a, b)
  assert.equal(state.kind, 'golf')
  assert.equal(state.phase, 'guess')
  assert.equal(state.msLeft, null)
  for (let round = 1; round <= 5; round++) {
    state = await shoot(a, round, 1, HOLED)
    assert.equal(state.phase, 'guess', 'the hole waits for the others')
    assert.deepEqual(state.players.map((p) => p.locked), [true, false])
    assert.equal((await shoot(a, round, 2, HOLED)).shots.filter((s) => s.seat === 1 && s.round === round).length, 1, 'no shots after the end')
    const strokes = [4, 3, 5, 4, 4][round - 1] + 3
    // Water costs two strokes. The same shot sent twice counts once.
    await shoot(b, round, 1, { ...HOLED, outcome: 'water' })
    await shoot(b, round, 1, { ...HOLED, outcome: 'water' })
    for (let n = 2; n < strokes; n++) {
      assert.equal(state.phase, 'guess')
      state = await shoot(b, round, n, LATE)
    }
    assert.equal(state.phase, 'reveal')
    await ready(a)
    state = await ready(b)
  }
  assert.equal(state.phase, 'final')
  assert.equal(state.shots.filter((s) => s.seat === 1).length, 5)
  const { shots, ...rest } = await start(a, b)
  assert.deepEqual([rest.game, rest.phase, shots], [2, 'guess', []])
})

test('golf room: someone who left does not hold the hole, and bad shots are refused', async () => {
  const [a, b, c] = await open('golf', 'א', 'ב', 'ג')
  await start(a, b, c)
  await assert.rejects(shoot(a, 1, 1, { ...HOLED, outcome: 'magic' }))
  await assert.rejects(shoot(a, 1, 1, { ...HOLED, tier: 9 }))
  await shoot(a, 1, 1, HOLED)
  await shoot(b, 1, 1, HOLED)
  await as(c, 'leave')
  assert.equal((await as(a, 'state')).phase, 'reveal')
})

test('the server ends a hole like the daily game', async () => {
  const { holeScore, PARS } = await vite.ssrLoadModule('/src/golf/rules.ts')
  let seed = 5
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const [a, b] = await open('golf', 'א', 'ב')
  await start(a, b)
  for (let round = 1; round <= 5; round++) {
    const shots = []
    while (holeScore(shots, PARS[round - 1]) === null) {
      shots.push({ ...HOLED, outcome: ['short', 'water', 'out', 'clock', 'green', 'long', 'holed'][Math.floor(random() * 7)] })
      const state = await shoot(a, round, shots.length, shots.at(-1))
      assert.equal(state.players[0].locked, holeScore(shots, PARS[round - 1]) !== null)
    }
    await shoot(b, round, 1, HOLED)
    await ready(a), await ready(b)
  }
})

test('a daily competition: join by link, first result counts, points against the others', async () => {
  const today = (await server.admin.query('select game.today() as day')).rows[0].day
  const a = await server.rpc('cup_create', { p_title: ' המשפחה ', p_name: 'נועה' })
  const code = a.state.code
  assert.equal(a.state.name, 'המשפחה')
  assert.equal(code.length, 8)
  const b = await server.rpc('cup_join', { p_code: code.toLowerCase(), p_name: 'איתי' })
  const c = await server.rpc('cup_join', { p_code: code, p_name: 'דנה' })
  const send = (who, ...results) => server.rpc('cup_send', { p_code: code, p_token: who.token, p_results: results.map(([kind, day, total]) => ({ kind, day, total })) })
  await send(a, ['map', today, 700], ['golf', today, 12])
  await send(b, ['map', today, 500], ['golf', today, 15])
  await send(b, ['map', today, 999])
  // Not from these days, or not a possible result.
  await send(c, ['map', today - 3, 800], ['map', today + 1, 800], ['photo', today, 60000], ['golf', today, 1], ['chess', today, 5])
  const state = await send(c, ['map', today, 500])
  const points = Object.fromEntries(state.members.map((m) => [m.name, m.total]))
  assert.deepEqual(points, { נועה: 3 + 2, איתי: 1 + 1, דנה: 1 })
  assert.equal(state.members.find((m) => m.me).name, 'דנה')
  assert.equal(state.members[1].recent.find((r) => r.kind === 'map').total, 500)
  const seen = await server.rpc('cup_state', { p_code: code })
  assert.ok(seen.members.every((m) => !m.me))
  assert.ok(!JSON.stringify(seen).includes(a.token), 'the table never shows a token')
  await assert.rejects(server.rpc('cup_send', { p_code: code, p_token: '00000000-0000-0000-0000-000000000000', p_results: [] }), /no_seat/)
  for (const who of [a, b, c]) await server.rpc('cup_leave', { p_code: code, p_token: who.token })
  await assert.rejects(server.rpc('cup_state', { p_code: code }), /no_room/)
})
