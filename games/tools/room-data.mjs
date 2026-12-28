// Writes the migrations that hold the rooms' own places and photos: 0002_room_data.sql from the district
// shapes and supabase/places.json, and 0004_photo_data.sql from supabase/photos.json.
import { readFileSync, writeFileSync } from 'node:fs'

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const text = (value) => `'${value.replaceAll("'", "''")}'`

const rings = Object.entries(read('../src/map/districts.json')).flatMap(([key, { rings }]) =>
  rings.map((ring) => `(${text(key)}, '(${ring.map(([lon, lat]) => `(${lon},${lat})`).join(',')})')`),
)
const places = read('../supabase/places.json').map(
  (p) => `(${p.level}, ${text(p.name)}, ${text(p.area)}, ${p.lat}, ${p.lon}, ${text(p.fact)})`,
)

writeFileSync(
  new URL('../supabase/migrations/0002_room_data.sql', import.meta.url),
  `-- Written by tools/room-data.mjs.
-- Districts: © OpenStreetMap contributors, Overture Maps Foundation (ODbL), and Natural Earth.
insert into game.district (key, ring) values
${rings.join(',\n')};

insert into game.place (level, name, area, lat, lon, fact) values
${places.join(',\n')};
`,
)

const photos = read('../supabase/photos.json').map(
  (p) =>
    `(${[text(p.id), p.ratio, p.year, p.lat, p.lon, ...[p.place, p.caption, p.credit, p.license, p.licenseUrl, p.source].map(text)].join(', ')})`,
)
writeFileSync(
  new URL('../supabase/migrations/0004_photo_data.sql', import.meta.url),
  `-- Written by tools/room-data.mjs.
insert into game.photo (code, ratio, year, lat, lon, place, caption, credit, license, license_url, source) values
${photos.join(',\n')};
`,
)
