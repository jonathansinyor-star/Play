import { load, save } from '../core/storage'
import type { RoomState } from '../room/api'
import { holeScore, PARS, PICK_UP, type Shot } from './rules'

const key = (day: number) => `golf.day.${day}`
/** The shots of every hole that was started. */
export const loadShots = (day: number) => load<Shot[][]>(key(day), [])
export const saveShots = (day: number, holes: Shot[][]) => save(key(day), holes)

/** Scores of the finished holes. */
export const scoresOf = (holes: Shot[][]) =>
  holes.map((shots, hole) => holeScore(shots, PARS[hole])).filter((score) => score !== null)
export const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
/** Strokes over par on the finished holes. */
export const againstPar = (scores: number[]) => sum(scores) - sum(PARS.slice(0, scores.length))

export const roomShots = (state: RoomState, seat: number, round: number): Shot[] =>
  state.shots?.filter((s) => s.seat === seat && s.round === round) ?? []
/** Every player's score on each hole. A hole that was left in the middle counts as three over par. */
export const golfScores = (state: RoomState): Record<number, number[]> =>
  Object.fromEntries(
    state.players.map((p) => [
      p.seat,
      PARS.map((par, i) => holeScore(roomShots(state, p.seat, i + 1), par) ?? par + PICK_UP),
    ]),
  )
