import { load, save } from '../core/storage'
import type { PhotoGuess } from './scoring'

const key = (day: number) => `photo.day.${day}`
export const loadGuesses = (day: number) => load<PhotoGuess[]>(key(day), [])
export const saveGuesses = (day: number, guesses: PhotoGuess[]) => save(key(day), guesses)

/** Kept beside the guesses, so the list of past days needs no photos. */
const pointsKey = (day: number) => `photo.points.${day}`
export const loadPoints = (day: number) => load<number | null>(pointsKey(day), null)
export const savePoints = (day: number, points: number) => save(pointsKey(day), points)
