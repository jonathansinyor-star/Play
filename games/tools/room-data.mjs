// Usage: node tools/room-data.mjs 0008_more_photos.sql
// Writes a migration with the rooms' own photos that no earlier migration has, from supabase/photos.json. The places
// are in 0002 and 0006, and supabase/places.json is a copy of them for the tests and the English names.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const text = (value) => `'${value.replaceAll("'", "''")}'`

const NAME = process.argv[2]
if (!/^\d{4}_\w+\.sql$/.test(NAME)) throw new Error('Give the new file a name, like 0008_more_photos.sql')
const folder = new URL('../supabase/migrations/', import.meta.url)
const before = readdirSync(folder)
  .filter((name) => name !== NAME)
  .map((name) => readFileSync(new URL(name, folder), 'utf8'))
  .join()

const added = read('../supabase/photos.json').filter((p) => !before.includes(`'${p.id}'`))
const photos = added.map(
  (p) =>
    `(${[text(p.id), p.ratio, p.year, p.lat, p.lon, ...[p.place, p.caption, p.credit, p.license, p.licenseUrl, p.source].map(text)].join(', ')})`,
)
writeFileSync(
  new URL(NAME, folder),
  `-- Written by tools/room-data.mjs.
insert into game.photo (code, ratio, year, lat, lon, place, caption, credit, license, license_url, source) values
${photos.join(',\n')};
`,
)
