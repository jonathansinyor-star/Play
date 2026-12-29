import { distanceKm, type LatLon } from '../map/geo'

export interface PhotoGuess extends LatLon {
  year: number
}

export interface PhotoScore {
  km: number
  yearsOff: number
  yearPoints: number
  placePoints: number
  points: number
}

export const FIRST_YEAR = 1900
export const LAST_YEAR = 2026
export const MAX_PART = 5000
export const MAX_ROUND = 2 * MAX_PART
export const MAX_TOTAL = 5 * MAX_ROUND

/** The first metres are free, so a pin on the right street is a perfect one. */
const FREE_KM = 0.05
/**
 * TimeGuessr measures distances across the world. Ours are inside one country, about 48 times
 * smaller, as in the map game (16,250 km against 340 km).
 */
const WORLD = 16250 / 340

export const yearPoints = (yearsOff: number) => Math.round(MAX_PART / (1 + (yearsOff / 12) ** 2))

export function placePoints(km: number): number {
  const d = Math.max(0, km - FREE_KM) * WORLD
  return Math.round(MAX_PART * Math.exp(-((d / 6000) ** 0.62) - (d / 3000) ** 1.5))
}

export function scorePhoto(guess: PhotoGuess, answer: LatLon & { year: number }): PhotoScore {
  const km = distanceKm(guess, answer)
  const yearsOff = Math.abs(guess.year - answer.year)
  const year = yearPoints(yearsOff)
  const place = placePoints(km)
  return { km, yearsOff, yearPoints: year, placePoints: place, points: year + place }
}

const TIERS: [number, string][] = [
  [4750, '🟩🟩🟩'],
  [4250, '🟩🟩🟨'],
  [3500, '🟩🟩⬛'],
  [2500, '🟩🟨⬛'],
  [1500, '🟩⬛⬛'],
  [500, '🟨⬛⬛'],
  [0, '⬛⬛⬛'],
]
export const squares = (points: number) => TIERS.find(([min]) => points >= min)![1]
