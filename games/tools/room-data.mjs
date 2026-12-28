// Writes 0004_photo_data.sql, the rooms' own photos, from supabase/photos.json. The places are in 0002 and 0006,
// and supabase/places.json is a copy of them for the tests and the English names.
import { readFileSync, writeFileSync } from 'node:fs'

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const text = (value) => `'${value.replaceAll("'", "''")}'`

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
