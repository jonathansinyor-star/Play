import type { GameName } from '../core/stats'
import { load, save } from '../core/storage'
import { roomsReady } from '../room/address'

/** A daily competition this browser takes part in. */
export interface MyCup {
  code: string
  name: string
  token: string
}
export interface Result {
  kind: GameName
  day: number
  total: number
}
export interface CupMember {
  id: number
  name: string
  me: boolean
  total: number
  week: number
  days: number
  /** Today and yesterday. */
  recent: (Result & { points: number })[]
}
export interface CupState {
  code: string
  name: string
  today: number
  members: CupMember[]
}

export const myCups = () => load<MyCup[]>('cups', [])
export const saveCup = (cup: MyCup) => save('cups', [cup, ...myCups().filter((c) => c.code !== cup.code)])
export const forgetCup = (code: string) => save('cups', myCups().filter((c) => c.code !== code))

const results = () => load<Result[]>('cup.results', [])

/** Notes a daily that was played on its own day, and sends it to every competition. */
export function keepResult(kind: GameName, day: number, total: number) {
  const known = results().filter((r) => r.day >= day - 2)
  if (known.some((r) => r.kind === kind && r.day === day)) return
  save('cup.results', [...known, { kind, day, total }])
  void sendResults()
}

/** The table of one competition, after sending what was played. */
export async function sendTo(cup: MyCup): Promise<CupState> {
  const { call } = await import('../room/api')
  return call<CupState>('cup_send', { p_code: cup.code, p_token: cup.token, p_results: results() })
}

/** What does not arrive now is sent again when the home page or the table opens. */
export async function sendResults() {
  if (roomsReady && results().length) await Promise.allSettled(myCups().map(sendTo))
}
