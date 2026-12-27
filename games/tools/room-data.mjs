// Writes supabase/migrations/0002_room_data.sql from the district shapes and supabase/places.json.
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
