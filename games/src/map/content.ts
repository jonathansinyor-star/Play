import days from './days.json'
import type { Place } from './scoring'

export interface MapDay {
  title: string
  intro: string
  places: Place[]
}

export const DAYS = days as MapDay[]

/** The written days repeat in order until more are added. */
export function contentFor(day: number): MapDay {
  return DAYS[(day - 1) % DAYS.length]
}
