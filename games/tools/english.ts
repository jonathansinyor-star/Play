import { copyFileSync, cpSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
/** The photo game's days, with English names and captions. */
const PHOTO_DAYS = 'english/photo-days'
/** The street map with English names. */
const MAP = 'english/map/israel.pmtiles'
const HEBREW = /[\u0590-\u05ff]/

/** Files with an English one of their own. */
const SWAPS: Record<string, string> = {
  'src/map/days.json': 'english/days.json',
  'src/golf/questions.txt': 'english/questions.txt',
  'src/golf/match.ts': 'english/match.ts',
  'src/golf/other.ts': 'english/other.ts',
  'src/room/names.ts': 'english/names.ts',
}

/** Takes answers typed in Hebrew, so it needs the Hebrew files as they are. */
const HEBREW_READER = 'english/other.ts'
const HEBREW_FILES = ['src/golf/match.ts', 'src/golf/questions.txt']

/** Reads english/text.txt. */
function readTexts() {
  const texts = new Map<string, [string, string][]>()
  let file = ''
  for (const line of readFileSync(`${ROOT}english/text.txt`, 'utf8').split('\n')) {
    if (line.startsWith('//') || !line.trim()) continue
    if (line.startsWith('# ')) texts.set((file = line.slice(2).trim()), [])
    else {
      const cut = line.lastIndexOf(' => ')
      texts.get(file)!.push([line.slice(0, cut), line.slice(cut + 4)])
    }
  }
  return texts
}

/** Builds the same games in English: "npm run dev:en" and "npm run build:en". */
export function english(): Plugin {
  const texts = readTexts()
  let out = ''
  const translate = (file: string, code: string) => {
    const own = texts.get(file) ?? []
    for (const [hebrew] of own) if (!code.includes(hebrew)) throw new Error(`${file} no longer has: ${hebrew}`)
    // The longest first, so that a short text never cuts a longer one.
    const all = [...own, ...texts.get('*')!].sort((a, b) => b[0].length - a[0].length)
    let result = code
    for (const [hebrew, text] of all) result = result.replaceAll(hebrew, () => text)
    const left = result.split('\n').find((line) => HEBREW.test(line))
    if (left) throw new Error(`${file} has a text without English: ${left.trim()}`)
    return result
  }
  return {
    name: 'english',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      const found = await this.resolve(source, importer, { ...options, skipSelf: true })
      if (!found?.id.startsWith(ROOT)) return null
      const [path, query] = found.id.slice(ROOT.length).split('?')
      if (importer?.split('?')[0] === `${ROOT}${HEBREW_READER}`) return null
      return SWAPS[path] ? `${ROOT}${SWAPS[path]}${query ? `?${query}` : ''}` : null
    },
    transform(code, id) {
      const file = id.split('?')[0].slice(ROOT.length)
      if (!id.startsWith(`${ROOT}src/`) || !/\.tsx?$/.test(file) || HEBREW_FILES.includes(file)) return null
      return { code: translate(file, code), map: null }
    },
    transformIndexHtml: { order: 'pre', handler: (html) => translate('index.html', html) },
    configureServer(server) {
      server.middlewares.use((request, _, next) => {
        if (request.url?.startsWith('/map/israel.pmtiles')) request.url = `/${MAP}`
        if (request.url?.startsWith('/photo-days/')) request.url = `/english${request.url}`
        next()
      })
    },
    configResolved: (config) => void (out = resolve(config.root, config.build.outDir)),
    writeBundle: () => {
      copyFileSync(`${ROOT}${MAP}`, `${out}/map/israel.pmtiles`)
      cpSync(`${ROOT}${PHOTO_DAYS}`, `${out}/photo-days`, { recursive: true })
      if (process.env.VITE_PHOTOS) rmSync(`${out}/photos`, { recursive: true })
    },
  }
}
