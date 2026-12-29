import type { RoomRound } from './api'

/** The server sends Hebrew names. The English build has a file of its own that translates them. */
export const named = (round: RoomRound): RoomRound => round
