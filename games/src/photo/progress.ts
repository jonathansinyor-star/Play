import { load, save } from '../core/storage'
import type { PhotoGuess } from './scoring'

const key = (day: number) => `photo.day.${day}`
export const loadGuesses = (day: number) => load<PhotoGuess[]>(key(day), [])
export const saveGuesses = (day: number, guesses: PhotoGuess[]) => save(key(day), guesses)
