/** Finds what a player meant, for English answers. The twin of src/golf/match.ts, with the same levels. */
import { searchWith } from '../src/golf/search'

function words(text: string): string[] {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['"’‘`´“”.]/g, '')
    .replace(/&/g, ' and ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

const SMALL = new Set(['the', 'a', 'an', 'some', 'my'])
/** Words that may stand before or after a name: "Kibbutz Degania" is the same as "Degania". */
const BEFORE = new Set(words('mount mt har kibbutz moshav city lake river nahal wadi ministry department tribe book rabbi fc king queen president'))
const AFTER = new Set(
  words(
    'river stream street road boulevard junction interchange station neighbourhood neighborhood museum university college ' +
      'ministry tribe tree flower bird salad cheese juice filling topping flavour flavor sauce costume band national park',
  ),
)

/** Spellings of Hebrew names meet here: Tzfat and Zfat, Khalas and Chalas, Akko and Acco. */
const loose = (key: string) =>
  key
    .replace(/kh|ch/g, 'h')
    .replace(/tz|ts/g, 'z')
    .replace(/ph/g, 'f')
    .replace(/ck|c|q/g, 'k')
    .replace(/w/g, 'v')
    .replace(/ee|ie|y/g, 'i')
    .replace(/oo|ou/g, 'u')
    .replace(/(.)\1+/g, '$1')
    .replace(/(?<=[aeiou])h$/, '')
const stem = (key: string) => {
  if (key.length < 4 || /(ss|us|is)$/.test(key)) return key
  return key
    .replace(/ies$/, 'y')
    .replace(/(ch|sh|x|o|ss)es$/, '$1')
    .replace(/s$/, '')
}

/** Keys from the strictest to the most forgiving. */
export function keysOf(text: string): string[][] {
  const typed = words(text)
  const all = typed.length > 1 && SMALL.has(typed[0]) ? typed.slice(1) : typed
  if (!all.length) return []
  const exact = [all.join('')]
  if (all.length > 1) {
    if (BEFORE.has(all[0])) exact.push(all.slice(all[1] === 'of' && all.length > 2 ? 2 : 1).join(''))
    if (AFTER.has(all.at(-1)!)) exact.push(all.slice(0, -1).join(''))
  }
  const levels = [exact.slice(0, 1), exact, exact.map(stem), exact.map(loose), exact.map((key) => loose(stem(key)))]
  return levels.map((keys) => [...new Set(keys)].filter((key) => key.length > 1 || key === exact[0]))
}

export const { indexOf, find } = searchWith(keysOf)
