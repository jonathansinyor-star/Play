/** Finds what a player meant. The room server uses the same keys, made by tools/room-data.mjs. */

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
  const levels = [exact.slice(0, 1), exact, exact.map(stem), exact.map(loose), exact.map((key) => loose(stem(key)))]
  return levels.map((keys) => [...new Set(keys)].filter((key) => key.length > 1 || key === exact[0]))
}

export function typedKeys(text: string): string[][] {
  const typed = keysOf(text)
  if (!/[a-z]/i.test(text) || /[א-ת]/.test(text)) return typed
  const meant = keysOf(fromEnglish(text))
  return typed.map((keys, level) => [...keys, ...(meant[level] ?? [])])
}

export interface Answer {
  name: string
  tier: number
  /** Other names for the same thing. */
  also: string[]
}

/** For each level, which answer a key belongs to. A key that fits two answers belongs to none. */
export function indexOf(answers: Answer[]): Map<string, number>[] {
  const levels = Array.from({ length: 5 }, () => new Map<string, number>())
  answers.forEach((answer, n) => {
    for (const name of [answer.name, ...answer.also])
      keysOf(name).forEach((keys, level) => {
        for (const key of keys) {
          const owner = levels[level].get(key)
          levels[level].set(key, owner === undefined || owner === n ? n : -1)
        }
      })
  })
  return levels
}

export type Match = { kind: 'found' | 'maybe'; answer: number } | { kind: 'none' }

export function find(text: string, index: Map<string, number>[]): Match {
  const typed = typedKeys(text)
  for (let level = 0; level < typed.length; level++)
    for (const key of typed[level]) {
      const answer = index[level].get(key)
      if (answer !== undefined && answer >= 0) return { kind: 'found', answer }
    }

  let best = 3
  let answer = -1
  for (const key of typed[1] ?? []) {
    if (key.length < 3) continue
    const limit = key.length < 5 ? 1 : key.length < 9 ? 2 : 3
    for (const [other, owner] of index[1]) {
      if (owner < 0 || other.length < 3) continue
      const distance = editDistance(key, other)
      if (distance > limit || distance > best || distance >= other.length - 1) continue
      if (distance < best) [best, answer] = [distance, owner]
      else if (owner !== answer) answer = -1
    }
  }
  return answer >= 0 ? { kind: 'maybe', answer } : { kind: 'none' }
}

export function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 9
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}
