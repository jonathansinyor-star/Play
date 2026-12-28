# איפה בארץ? (working title)

Three daily games in Hebrew, about Israel. The map game and the photo and year game are playable, alone
or in a room with friends. Word golf comes next.

## Map game

- Five places a day, one tap each, on a satellite map without names.
- A new map at midnight, Israel time. Day 1 is 27 December 2026.
- `100 · e^(-3.5 · km / 340)` points, with a bonus for the right district or region. Rounds 3, 4 and 5
  count 2, 3 and 3 times, so the most is 1,000. See `src/map/scoring.ts`.
- 14 days are written in `src/map/days.json`. After that they repeat, so add more before day 15.
- Guesses, statistics and settings stay in the browser. The answers of the daily map are in the page too.

## Photo and year game (איפה ומתי?)

- Five photos of Israel a day. Pin the place on a street map and choose a year from 1900 to 2026.
- Up to 5,000 points for the place and 5,000 for the year. The distances are shrunk from the world to
  Israel (340 km). See `src/photo/scoring.ts`.
- The photos, places, years and captions are in `tools/photos.json`. So far there are 34, all from 1917
  to 1946: five days, and nine for the rooms. After day five they repeat. Later years are still missing.
- To change the photos, edit that list, then run `python3 tools/photos.py FOLDER` with the cropped
  originals, and `node tools/room-data.mjs`.
- The street map is one file (`public/map/israel.pmtiles`), made by `tools/map_tiles.py`. A host that refuses
  that file type (a claude.ai page does) needs a build with `VITE_MAP_AS_TEXT=yes` and `map/israel.json`:
  a list of base64 pieces, each made from a multiple of 3 bytes.

## Rooms

- Two to eight players, a link or a five-letter code, no sign-in. Everyone gets the same five places and
  25 seconds for each, or the same five photos and 60 seconds. The game starts, and moves to the next place, when everybody is ready.
- A pin that was placed but not locked counts when the time runs out. Whoever is away for 45 seconds
  stops holding up the others.
- Rooms have places and photos of their own (`supabase/places.json`, `supabase/photos.json`), so they
  never give away a daily game.
- The server is a set of Postgres functions on Supabase (`supabase/migrations`). They keep the clock,
  hide the answers until the reveal and score the guesses. Browsers cannot read the tables. A room is
  deleted a day after its last use, when the next room opens.
- `node tools/room-data.mjs` writes the data migrations (0002 and 0004).

To play without Supabase, run `npm run rooms` (needs a local Postgres) and set `VITE_SUPABASE_URL` to
http://localhost:54321 and `VITE_SUPABASE_KEY` to anything. For the real one, copy `.env.example` to
`.env`. `npm run build` takes them from `.env.production`. Without them there are only the daily games.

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
- Photos: Matson Collection, Library of Congress, no known restrictions on publication. Each photo
  links to its source.
- Font: Rubik (SIL Open Font License).

`tools/` holds the scripts that made the pictures.
