# איפה בארץ? (working title)

Three daily games in Hebrew, about Israel. The map game and its rooms for friends are ready. The photo
and year game and word golf come next.

## Map game

- Five places a day, one tap each, on a satellite map without names.
- A new map at midnight, Israel time. Day 1 is 27 December 2026.
- `100 · e^(-3.5 · km / 340)` points, with a bonus for the right district or region. Rounds 3, 4 and 5
  count 2, 3 and 3 times, so the most is 1,000. See `src/map/scoring.ts`.
- 14 days are written in `src/map/days.json`. After that they repeat, so add more before day 15.
- Guesses, statistics and settings stay in the browser. The answers of the daily map are in the page too.

## Rooms

- Two to eight players, a link or a five-letter code, no sign-in. Everyone gets the same five places and
  25 seconds for each. The game starts, and moves to the next place, when everybody is ready.
- A pin that was placed but not locked counts when the time runs out. Whoever is away for 45 seconds
  stops holding up the others.
- Rooms have places of their own (`supabase/places.json`), so they never give away a daily map.
- The server is a set of Postgres functions on Supabase (`supabase/migrations`). They keep the clock,
  hide the answers until the reveal and score the guesses. Browsers cannot read the tables. A room is
  deleted a day after its last use, when the next room opens.
- `node tools/room-data.mjs` writes the second migration from the places and districts.

To play without Supabase, run `npm run rooms` (needs a local Postgres) and set `VITE_SUPABASE_URL` to
http://localhost:54321 and `VITE_SUPABASE_KEY` to anything. For the real one, copy `.env.example` to
`.env`. `npm run build` takes them from `.env.production`. Without them the game has only the daily map.

## Run it

```sh
npm install
npm run dev
npm test
npm run test:rooms   # needs a local Postgres
npm run build
```

The build is a folder of static files (`dist`) that works from any address.

## Sources

- Israel: Sentinel-2, "Contains modified Copernicus Sentinel data 2026".
- World and colours around Israel: NASA Blue Marble. Hills: Terrain Tiles on AWS Open Data.
- Districts: © OpenStreetMap contributors, Overture Maps Foundation (ODbL). Golan, coasts and lakes:
  Natural Earth.
- Font: Rubik (SIL Open Font License).

`tools/` holds the scripts that made the pictures.
