# איפה בארץ? (working title)

Three daily games in Hebrew, about Israel. The map game is ready. Rooms for friends, the photo and
year game, and word golf come next.

## Map game

- Five places a day, one tap each, on a satellite map without names.
- A new map at midnight, Israel time. Day 1 is 27 December 2026.
- `100 · e^(-3.5 · km / 340)` points, with a bonus for the right district or region. Rounds 3, 4 and 5
  count 2, 3 and 3 times, so the most is 1,000. See `src/map/scoring.ts`.
- 14 days are written in `src/map/days.json`. After that they repeat, so add more before day 15.
- Guesses, statistics and settings stay in the browser. The answers are in the page too, until there is
  a server.

## Run it

```sh
npm install
npm run dev
npm test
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
