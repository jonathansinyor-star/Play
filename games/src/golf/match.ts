/** Finds what a player meant. The room server uses the same keys, made by tools/room-data.mjs. */
import { searchWith } from './search'

// The same keys on a Hebrew keyboard, for typing with the keyboard left in English.
const ENGLISH = "qwertyuiopasdfghjkl;'zxcvbnm,./"
const HEBREW = "/'קראטוןםפשדגכעיחלךף,זסבהנמצתץ."
const FINALS: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' }
const fromEnglish = (text: string) =>
  [...text.toLowerCase()].map((letter) => HEBREW[ENGLISH.indexOf(letter)] ?? letter).join('')

function words(text: string): string[] {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0591-\u05bd\u05bf-\u05c7\u0300-\u036f]/g, '')
    .replace(/['"׳״’‘`´“”.]/g, '')
    .replace(/[ךםןףץ]/g, (letter) => FINALS[letter])
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

/** Words that may stand before a name: "קיבוץ דגניה" is the same as "דגניה". */
const KINDS = new Set(
  words(
    'את של עם אל על זה יש עיר העיר קיבוץ מושב מושבה יישוב ישוב שכונת רחוב שדרות דרך כביש צומת מחלף תחנת נחל הר הרי תל ' +
      'חוף פארק גן מוזיאון מבצר נמל שוק להקת הזמר הזמרת סלט מרק עוגת גבינת לחם מיץ ממרח חברת רשת בנק קפה חג פרח עץ ' +
      'ציפור דג נחש חיל חטיבת גדוד יחידת שבט ספר המלך הנביא משרד מפלגת תנועת',
  ),
)

/** Words that may stand after a name: "דוד המלך". */
const TITLES = new Set(words('המלך המלכה הנביא הנשיא הקטן הקטנה הגדול הגדולה'))

/** Full and short spelling meet here: אומץ and אמץ, ג'ירפה and גירפה. */
const loose = (key: string) => key[0] + key.slice(1).replace(/[וי]/g, '')
const stem = (key: string) => {
  const bare = key.length > 3 && key[0] === 'ה' ? key.slice(1) : key
  return bare.length > 4 ? bare.replace(/(ימ|ות|ה|ת)$/, '') : bare
}

/** Keys from the strictest to the most forgiving. */
export function keysOf(text: string): string[][] {
  const all = words(text)
  if (!all.length) return []
  const exact = [all.join('')]
  if (all.length > 1 && KINDS.has(all[0])) exact.push(all.slice(1).join(''))
  if (all.length > 1 && TITLES.has(all.at(-1)!)) exact.push(all.slice(0, -1).join(''))
  const levels = [exact.slice(0, 1), exact, exact.map(stem), exact.map(loose), exact.map((key) => loose(stem(key)))]
  // What is left of a short word fits too many others.
  const shortest = [1, 2, 2, 3, 3]
  return levels.map((keys, level) => [...new Set(keys)].filter((key) => key.length >= shortest[level] || key === exact[0]))
}

export function typedKeys(text: string): string[][] {
  const typed = keysOf(text)
  if (!/[a-z]/i.test(text) || /[א-ת]/.test(text)) return typed
  const meant = keysOf(fromEnglish(text))
  return typed.map((keys, level) => [...keys, ...(meant[level] ?? [])])
}

export const { indexOf, find } = searchWith(keysOf, typedKeys)
