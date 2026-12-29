import { keepResult } from '../cup/cups'
import { load, save } from './storage'

export interface Stats {
  played: number
  best: number
  sum: number
  streak: number
  longest: number
  lastDay: number
}

export type GameName = 'map' | 'photo' | 'golf'

const EMPTY: Stats = { played: 0, best: 0, sum: 0, streak: 0, longest: 0, lastDay: 0 }
export const loadStats = (game: GameName) => load<Stats>(`${game}.stats`, EMPTY)

/** Counts a finished daily once. Older days do not change the streak. */
export function recordDaily(game: GameName, day: number, total: number, best: 'highest' | 'lowest' = 'highest'): Stats {
  keepResult(game, day, total)
  const stats = loadStats(game)
  if (day <= stats.lastDay) return stats
  const streak = stats.lastDay === day - 1 ? stats.streak + 1 : 1
  const next: Stats = {
    played: stats.played + 1,
    best: !stats.played ? total : best === 'lowest' ? Math.min(stats.best, total) : Math.max(stats.best, total),
    sum: stats.sum + total,
    streak,
    longest: Math.max(stats.longest, streak),
    lastDay: day,
  }
  save(`${game}.stats`, next)
  return next
}
