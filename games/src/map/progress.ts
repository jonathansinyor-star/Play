import { load, save } from '../core/storage'
import type { LatLon } from './geo'

export interface Stats {
  played: number
  best: number
  sum: number
  streak: number
  longest: number
  lastDay: number
}

export interface Settings {
  confirm: boolean
}

const roundKey = (day: number) => `map.day.${day}`

export const loadGuesses = (day: number) => load<LatLon[]>(roundKey(day), [])
export const saveGuesses = (day: number, guesses: LatLon[]) => save(roundKey(day), guesses)

const EMPTY: Stats = { played: 0, best: 0, sum: 0, streak: 0, longest: 0, lastDay: 0 }
export const loadStats = () => load<Stats>('map.stats', EMPTY)

/** Counts a finished daily once. Older days do not change the streak. */
export function recordDaily(day: number, total: number): Stats {
  const stats = loadStats()
  if (day <= stats.lastDay) return stats
  const streak = stats.lastDay === day - 1 ? stats.streak + 1 : 1
  const next: Stats = {
    played: stats.played + 1,
    best: Math.max(stats.best, total),
    sum: stats.sum + total,
    streak,
    longest: Math.max(stats.longest, streak),
    lastDay: day,
  }
  save('map.stats', next)
  return next
}

export const loadSettings = () => load<Settings>('map.settings', { confirm: false })
export const saveSettings = (settings: Settings) => save('map.settings', settings)

export const tutorialDone = () => load('map.tutorial', false)
export const finishTutorial = () => save('map.tutorial', true)
