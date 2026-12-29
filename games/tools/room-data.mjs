// Usage: node tools/room-data.mjs 0009_name.sql
// Writes a migration with the rooms' own photos that no earlier migration has, from supabase/photos.json. The places
// are in 0002 and 0006, and supabase/places.json is a copy of them for the tests and the English names.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const text = (value) => `'${value.replaceAll("'", "''")}'`

const NAME = process.argv[2]
if (!/^\d{4}_\w+\.sql$/.test(NAME)) throw new Error('Give the new file a name, like 0009_hundreds_of_photos.sql')
const folder = new URL('../supabase/migrations/', import.meta.url)
const before = readdirSync(folder)
  .filter((name) => name !== NAME)
  .map((name) => readFileSync(new URL(name, folder), 'utf8'))
  .join()

// Licences repeat, and so do the ends of the credits and the starts of the links, so each is written once.
const COMMONS = 'https://commons.wikimedia.org/?curid='
const CREDIT = ', ויקישיתוף'
const added = read('../supabase/photos.json').filter((p) => !before.includes(`'${p.id}'`))
const licenses = [...new Map(added.map((p) => [p.license + p.licenseUrl, [p.license, p.licenseUrl]])).values()]
const rows = added.map((p) => {
  if (!p.source.startsWith(COMMONS) || !p.credit.endsWith(CREDIT)) throw new Error(`Not a Commons photo: ${p.id}`)
  const license = licenses.findIndex(([name, url]) => name === p.license && url === p.licenseUrl)
  return `(${[text(p.id), p.ratio, p.year, p.lat, p.lon, text(p.place), text(p.caption), text(p.credit.slice(0, -CREDIT.length)), license, p.source.slice(COMMONS.length)].join(', ')})`
})
writeFileSync(
  new URL(NAME, folder),
  `-- Written by tools/room-data.mjs.
insert into game.photo (code, ratio, year, lat, lon, place, caption, credit, license, license_url, source)
select code, ratio, year, lat, lon, place, caption, credit || ${text(CREDIT)}, l.name, l.url, ${text(COMMONS)} || page
from (values
${rows.join(',\n')}
) p (code, ratio, year, lat, lon, place, caption, credit, license, page)
join (values
${licenses.map(([name, url], n) => `(${n}, ${text(name)}, ${text(url)})`).join(',\n')}
) l (n, name, url) on l.n = p.license;
`,
)
