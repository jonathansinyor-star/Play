import { load, save } from '../core/storage'
import type { LatLon } from './geo'

export interface Settings {
  confirm: boolean
}

const roundKey = (day: number) => `map.spots.${day}`

export const loadGuesses = (day: number) => load<LatLon[]>(roundKey(day), [])
export const saveGuesses = (day: number, guesses: LatLon[]) => save(roundKey(day), guesses)

export const loadSettings = () => load<Settings>('map.settings', { confirm: false })
export const saveSettings = (settings: Settings) => save('map.settings', settings)

export const tutorialDone = () => load('map.tutorial', false)
export const finishTutorial = () => save('map.tutorial', true)
