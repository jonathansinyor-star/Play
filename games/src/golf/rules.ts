/** The rules of the golf game. Distances are in yards, measured along the hole from the tee. */
export interface Tier {
  rarity: string
  club: string
  min: number
  max: number
  color: string
  square: string
  line: string
}

export const TIERS: Tier[] = [
  { rarity: 'נפוצה', club: 'צ׳יפ', min: 40, max: 60, color: '#b4c2b7', square: '⬜', line: 'את זה כולם אומרים.' },
  { rarity: 'לא נפוצה', club: 'וודג׳', min: 80, max: 120, color: '#45d3c0', square: '🟩', line: 'מוכרת, אבל לא הראשונה שעולה לראש.' },
  { rarity: 'נדירה', club: 'איירון', min: 140, max: 180, color: '#7ba2ff', square: '🟦', line: 'על זה צריך לחשוב רגע.' },
  { rarity: 'אגדית', club: 'ווד', min: 200, max: 240, color: '#ffc93c', square: '🟨', line: 'רוב האנשים לא מגיעים לזה.' },
  { rarity: 'מיתית', club: 'דרייבר', min: 260, max: 300, color: '#ff6b84', square: '🟥', line: 'כמעט אף אחד לא אומר את זה.' },
]

export const PARS = [4, 3, 5, 4, 4]
export const PAR = 20
/** A hole ends this many strokes over par. */
export const PICK_UP = 3
export const CLOCK = 25
export const GREEN = 25
export const WATER = 45
export const BEHIND = 10
const GRACE = 4
const LENGTHS: Record<number, [number, number]> = { 3: [110, 170], 4: [220, 290], 5: [320, 400] }
/** How far past the hole a putt rolls when the answer is too rare. */
const ROLL: [number, number][] = [[0, 0], [5, 8], [9, 13], [14, 18], [19, 24]]

/** The same text always gives the same number, on every device. */
export function hash(text: string): number {
  let h = 2166136261
  for (const letter of text) h = Math.imul(h ^ letter.codePointAt(0)!, 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 2246822519)
  return (h ^ (h >>> 13)) >>> 0
}
const between = (seed: string, min: number, max: number) => min + (hash(seed) % (max - min + 1))

export const lengthOf = (round: string, hole: number) => between(`${round}/${hole}`, ...LENGTHS[PARS[hole]])

/** One answer to one question always flies the same distance. */
export const yardsOf = (question: string, answer: string, tier: number) =>
  between(`${question}/${answer}`, TIERS[tier].min, TIERS[tier].max)
export const rollOf = (question: string, answer: string, tier: number) => between(`${question}/${answer}/roll`, ...ROLL[tier])

export type Outcome = 'holed' | 'green' | 'short' | 'long' | 'water' | 'out' | 'clock'

export interface Shot {
  /** Empty when the clock ran out. */
  answer: string
  tier: number
  yards: number
  from: number
  /** Where the ball came down. After a penalty the next shot is played from `from` again. */
  to: number
  outcome: Outcome
}

export const inRange = (tier: number, left: number) =>
  left >= (tier === 0 ? 0 : TIERS[tier].min - GRACE) && left <= TIERS[tier].max + GRACE

export function play(length: number, from: number, answer: string, tier: number, yards: number, roll: number): Shot {
  const left = Math.abs(length - from)
  const direction = from > length ? -1 : 1
  const shot = (to: number, outcome: Outcome): Shot => ({ answer, tier, yards: Math.abs(to - from), from, to, outcome })
  if (left <= GREEN) return tier === 0 ? shot(length, 'holed') : shot(length + direction * roll, 'green')
  if (inRange(tier, left)) return shot(length, 'holed')
  const to = from + direction * yards
  if (to > length + WATER) return shot(to, 'water')
  if (to < -BEHIND) return shot(to, 'out')
  if (Math.abs(length - to) <= GREEN) return shot(to, 'green')
  return shot(to, to > length ? 'long' : 'short')
}

export const lateShot = (from: number): Shot => ({ answer: '', tier: -1, yards: 0, from, to: from, outcome: 'clock' })

export const isPenalty = (shot: Shot) => shot.outcome === 'water' || shot.outcome === 'out'
export const strokesOf = (shots: Shot[]) => shots.reduce((sum, shot) => sum + (isPenalty(shot) ? 2 : 1), 0)
export const ballAt = (shots: Shot[]) => {
  const last = shots.at(-1)
  return !last ? 0 : isPenalty(last) ? last.from : last.to
}

/** Strokes for a finished hole, or null while it is still being played. */
export function holeScore(shots: Shot[], par: number): number | null {
  const strokes = strokesOf(shots)
  if (shots.at(-1)?.outcome === 'holed') return Math.min(strokes, par + PICK_UP)
  return strokes >= par + PICK_UP ? par + PICK_UP : null
}

const NAMES: Record<number, string> = {
  [-4]: 'קונדור',
  [-3]: 'אלבטרוס',
  [-2]: 'איגל',
  [-1]: 'בירדי',
  0: 'פאר',
  1: 'בוגי',
  2: 'דאבל בוגי',
  3: 'טריפל בוגי',
}
export const scoreName = (strokes: number, par: number) => (strokes === 1 ? 'הול אין וואן' : NAMES[strokes - par])
export const overPar = (score: number) => (score === 0 ? 'E' : score > 0 ? `+${score}` : `−${-score}`)

/** The clubs worth thinking about from here, and what they would do. */
export function advice(left: number): { kind: 'putt' | 'in' | 'green' | 'far'; tiers: number[] } {
  if (left <= GREEN) return { kind: 'putt', tiers: [0] }
  const all = TIERS.map((_, tier) => tier)
  const sink = all.filter((tier) => inRange(tier, left))
  if (sink.length) return { kind: 'in', tiers: sink }
  const close = all.filter((tier) => TIERS[tier].max >= left - GREEN && TIERS[tier].min <= left + GREEN)
  return close.length ? { kind: 'green', tiers: close } : { kind: 'far', tiers: [4] }
}
