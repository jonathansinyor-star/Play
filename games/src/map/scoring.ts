import { distanceKm, districtAt, regionAt, type LatLon } from './geo'

export interface Place extends LatLon {
  name: string
  area: string
  fact: string
  /** Large places, such as lakes, count as hit anywhere within this distance. */
  radiusKm?: number
}

export interface RoundScore {
  km: number
  percent: number
  points: number
  /** Points added for the right district or region. */
  boost: number
  boostFor: 'district' | 'region' | null
}

/**
 * Two curves together. 60 points are for the right area and fade over the length of the country.
 * 40 are for the exact spot and are nearly gone after 15 km, so finding the town is not enough.
 */
const AREA = { points: 60, km: 70 }
const SPOT = { points: 40, km: 5 }
/** A tap this close is on the spot. */
const TOLERANCE_KM = 0.3
const DISTRICT_FLOOR = 25
const REGION_FLOOR = 10
const BOOST_CAP = 80

export const MULTIPLIERS = [1, 1, 2, 3, 3]
export const MAX_TOTAL = 1000

export function basePercent(km: number): number {
  return AREA.points * Math.exp(-km / AREA.km) + SPOT.points * Math.exp(-km / SPOT.km)
}

export function scoreGuess(guess: LatLon, place: Place, round: number): RoundScore {
  const km = Math.max(0, distanceKm(guess, place) - (place.radiusKm ?? 0) - TOLERANCE_KM)
  const base = basePercent(km)
  const guessDistrict = districtAt(guess)
  const guessRegion = regionAt(guess)

  let boostFor: RoundScore['boostFor'] = null
  if (guessDistrict && guessDistrict === districtAt(place)) boostFor = 'district'
  else if (guessRegion && guessRegion === regionAt(place)) boostFor = 'region'

  const floor = boostFor === 'district' ? DISTRICT_FLOOR : boostFor === 'region' ? REGION_FLOOR : 0
  const boosted = Math.min(BOOST_CAP, floor + (base * (100 - floor)) / 100)
  const percent = Math.round(floor ? Math.max(base, boosted) : base)
  const boost = percent - Math.round(base)
  return {
    km,
    percent,
    points: percent * MULTIPLIERS[round],
    boost,
    boostFor: boost > 0 ? boostFor : null,
  }
}

/** How near a tap was, in words. */
export type Closeness = 'spot' | 'near' | 'area' | 'far'
export const closenessOf = (km: number): Closeness => (km <= 1 ? 'spot' : km <= 5 ? 'near' : km <= 25 ? 'area' : 'far')
export const CLOSENESS: Record<Closeness, string> = {
  spot: 'בדיוק בנקודה',
  near: 'ממש ליד',
  area: 'האזור הנכון, לא הנקודה',
  far: 'לא האזור הזה',
}

export function emojiFor(percent: number): string {
  if (percent === 100) return '🎯'
  if (percent >= 90) return '🔥'
  if (percent >= 75) return '👏'
  if (percent >= 50) return '🙂'
  if (percent >= 25) return '😬'
  return percent > 0 ? '🐪' : '🌊'
}

const REACTIONS: [number, string[]][] = [
  [100, ['בול! מדריך טיולים מוסמך.', 'בול! אתם גרים שם?']],
  [90, ['כמעט על השער.', 'קרוב מאוד. אפשר ללכת ברגל.']],
  [75, ['יפה, זה כבר אותו אזור חיוג.', 'קרוב. עוד פנייה אחת.']],
  [50, ['הכיוון נכון, היציאה לא.', 'לא רע. הוויז מחשב מסלול מחדש.']],
  [25, ['רחוק, אבל עדיין באותה מדינה.', 'זה כבר דורש עצירת קפה בדרך.']],
  [0, ['אפילו הגמל הלך לאיבוד.', 'נשמח לעזור עם מפה.']],
]

export function reactionFor(percent: number, seed: number): string {
  const [, lines] = REACTIONS.find(([min]) => percent >= min)!
  return lines[seed % lines.length]
}
