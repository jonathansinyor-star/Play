import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { LatLon } from '../map/geo'
import { server } from './address'

export interface RoomPlayer {
  seat: number
  name: string
  /** False for someone who joined after this game ended, and waits for the next. */
  playing: boolean
  ready: boolean
  here: boolean
  locked: boolean
  total: number
}

export interface RoomGuess extends LatLon {
  seat: number
  km: number
  percent: number
  points: number
  boost: number
  boostFor: 'district' | 'region' | null
}

export interface RoomRound {
  name: string
  area: string
  /** The rest comes only when the round is revealed. */
  lat?: number
  lon?: number
  fact?: string
  guesses?: RoomGuess[]
}

export interface RoomMessage {
  id: number
  seat: number
  name: string
  body: string
}

export interface RoomState {
  code: string
  phase: 'lobby' | 'countdown' | 'guess' | 'reveal' | 'final'
  game: number
  round: number
  msLeft: number | null
  mySeat: number
  players: RoomPlayer[]
  myPin: (LatLon & { locked: boolean }) | null
  rounds: RoomRound[]
  messages: RoomMessage[]
}

export type RoomProblem = 'no_room' | 'no_seat' | 'no_name' | 'playing' | 'full' | 'too_fast' | 'offline'
const PROBLEMS: RoomProblem[] = ['no_room', 'no_seat', 'no_name', 'playing', 'full', 'too_fast']

export class RoomError extends Error {
  constructor(readonly problem: RoomProblem) {
    super(problem)
  }
}

let client: SupabaseClient | null = null
function supabase() {
  client ??= createClient(server!.url, server!.key, { auth: { persistSession: false, autoRefreshToken: false } })
  return client
}

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(name, args)
  if (error) throw new RoomError(PROBLEMS.find((p) => p === error.message) ?? 'offline')
  return data as T
}

interface Entry {
  token: string
  state: RoomState
}

export const createRoom = (name: string) => call<Entry>('room_create', { p_name: name })
export const joinRoom = (code: string, name: string) => call<Entry>('room_join', { p_code: code, p_name: name })

/** Calls made from one seat in one room. */
export function seatIn(code: string, token: string) {
  const args = { p_code: code, p_token: token }
  return {
    state: () => call<RoomState>('room_state', args),
    ready: (ready: boolean) => call<RoomState>('room_ready', { ...args, p_ready: ready }),
    pin: (round: number, at: LatLon, lock: boolean) =>
      call<RoomState>('room_pin', { ...args, p_round: round, p_lat: at.lat, p_lon: at.lon, p_lock: lock }),
    say: (body: string) => call<RoomState>('room_say', { ...args, p_body: body }),
    leave: () => call<void>('room_leave', args),
    /** Calls back whenever something changes in the room. Returns a function that stops it. */
    listen(onChange: () => void, onStatus: (live: boolean) => void) {
      const channel = supabase()
        .channel(`room:${code}`)
        .on('broadcast', { event: 'changed' }, onChange)
        .subscribe((status) => onStatus(status === 'SUBSCRIBED'))
      return () => void supabase().removeChannel(channel)
    },
  }
}
export type Seat = ReturnType<typeof seatIn>
