# איפה בארץ? (working title)

Three daily games in Hebrew and English, about Israel: a map game, a photo and year game, and golf with
words. Each is played alone, or in a live room with friends. Live at https://hebrew-daily-games.vercel.app,
with English at `/en/`.

## Map game

- Five exact spots a day (a square, a station, a beach, a tel), one tap each, on a satellite map without names.
- A new map at midnight, Israel time. Day 1 is 27 December 2026.
- `60 · e^(-km / 70) + 40 · e^(-km / 5)` points: 60 for the right area and 40 for the exact spot, with a bonus for the right district or region. Rounds 3, 4 and 5
  count 2, 3 and 3 times, so the most is 1,000. See `src/map/scoring.ts`.
- 14 days are written in `src/map/days.json`. After that they repeat, so add more before day 15.
- Guesses, statistics and settings stay in the browser. The answers of the daily map are in the page too.

## Photo and year game (איפה ומתי?)

- Five photos of Israel a day. Pin the place on a street map and choose a year from 1900 to 2026.
- Up to 5,000 points for the place and 5,000 for the year. The distances are shrunk from the world to
  Israel (340 km). See `src/photo/scoring.ts`.
- The photos, places, years and captions are in `tools/photos.json`. There are 3,022, from 1900 to
  2026: 548 days, and 282 for the rooms. After day 548 they repeat. From day 27 on, every day takes one photo
  from each fifth of the years, in five different parts of the country, and a place stays away for about two weeks.
- Most spots come from the photo's own coordinates or from the named place on Wikidata, so some can be a few
  hundred metres off, or up to a few kilometres for a photo that only names a town. "Near" says so.
- Both languages use one copy of the photos: the English build looks for them in `../photos`.
- To change the photos, edit that list, then run `python3 tools/photos.py FOLDER` with the cropped
  originals, and `node tools/room-data.mjs 0010_name.sql`.
- The street map is one file (`public/map/israel.pmtiles`), made by `tools/map_tiles.py`. A host that refuses
  that file type (a claude.ai page does) needs a build with `VITE_MAP_AS_TEXT=yes` and `map/israel.json`:
  a list of base64 pieces, each made from a multiple of 3 bytes.

## Word golf (כמה רחוק?)

- Five holes a day. The rarer the answer, the farther the ball flies. The questions and answers are in
  `src/golf/questions.txt`, and the rarities in it are estimates, not measurements.
- Words of either language count in both versions, and so do small typos (`search.ts`). An answer that is not
  listed counts as an uncommon one when the player presses again. A question marked "!" has a complete list,
  so nothing else counts there.
- 100 questions, back after five days. Most are general and about a fifth are about Israel.

## English

- `npm run dev:en` runs it. `npm run build` puts it in `dist/en`.
- `english/text.txt` holds every text of the interface, file by file. The build stops if a Hebrew text has
  no English. The days, photos, questions and room names have files of their own in `english/`.

## Daily competition

- Friends join one table by opening a link, play the daily games whenever they like, and the results add
  up. In each game, every day: one point for playing and one for every friend with a worse result.
- The browser sends the results itself, so the table trusts the players. See `supabase/migrations/0007_cups.sql`.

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
- A migration that is already on the live server is never edited. Changes go in a new one.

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
- Photos: Matson Collection, Library of Congress, no known restrictions on publication, and
  Wikimedia Commons under each photo's own licence. Each photo names its photographer and licence and links
  to its source.
- Font: Rubik (SIL Open Font License).

`tools/` holds the scripts that made the pictures.
