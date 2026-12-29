import type { RoomRound } from '../src/room/api'
import rooms from './rooms.json'

const places: Record<string, Partial<RoomRound>> = rooms.places
const photos: Record<string, Partial<RoomRound>> = rooms.photos

/** The server sends Hebrew names. Only what it already sent is put into English. */
export function named(round: RoomRound): RoomRound {
  const english = round.photo ? photos[round.photo] : places[round.name ?? '']
  if (!english) return round
  const sent = Object.entries(english).filter(([key]) => round[key as keyof RoomRound] != null)
  return { ...round, ...Object.fromEntries(sent) }
}
