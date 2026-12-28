import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import type { LatLon } from '../map/geo'
import type { Shot } from '../golf/rules'
import { server, type RoomKind } from './address'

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

export interface MapGuess extends LatLon {
  seat: number
  km: number
  percent: number
  points: number
  boost: number
  boostFor: 'district' | 'region' | null
}

/** What was not chosen before the time ran out is null. */
export interface PhotoRoomGuess {
  seat: number
  lat: number | null
  lon: number | null
  year: number | null
  km: number | null
  yearPoints: number
  placePoints: number
  points: number
}

export interface RoomRound {
  /** The place. In the photo game it comes only when the round is revealed. */
  name?: string
  /** Map game only. */
  area?: string
  fact?: string
  /** Photo game only. */
  photo?: string
  ratio?: number
  year?: number
  caption?: string
  credit?: string
  license?: string
  licenseUrl?: string
  source?: string
  /** Only when the round is revealed. */
  lat?: number
  lon?: number
  guesses?: (MapGuess | PhotoRoomGuess)[]
}

/** A guess as it is sent: the photo game also has a year, and may send one part before the other. */
export interface Placed {
  lat?: number | null
  lon?: number | null
  year?: number | null
}

export interface RoomMessage {
  id: number
  seat: number
  name: string
  body: string
}

export interface RoomState {
  code: string
  kind: RoomKind
  phase: 'lobby' | 'countdown' | 'guess' | 'reveal' | 'final'
  game: number
  round: number
  msLeft: number | null
  mySeat: number
  players: RoomPlayer[]
  myPin: (Placed & { locked: boolean }) | null
  rounds: RoomRound[]
  messages: RoomMessage[]
  /** Golf only: every shot of this game, by hole and in order. */
  shots?: (Shot & { seat: number; round: number })[]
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

export async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(name, args)
  if (error) throw new RoomError(PROBLEMS.find((p) => p === error.message) ?? 'offline')
  return data as T
}

interface Entry {
  token: string
  state: RoomState
}

export const createRoom = (name: string, kind: RoomKind) =>
  call<Entry>('room_create', { p_name: name, p_kind: kind })
export const joinRoom = (code: string, name: string) => call<Entry>('room_join', { p_code: code, p_name: name })

/** What someone is writing at this moment. */
export interface Typed {
  seat: number
  text: string
}

/** Calls made from one seat in one room. */
export function seatIn(code: string, token: string) {
  const args = { p_code: code, p_token: token }
  let channel: RealtimeChannel | null = null
  return {
    state: () => call<RoomState>('room_state', args),
    ready: (ready: boolean) => call<RoomState>('room_ready', { ...args, p_ready: ready }),
    pin: (round: number, { lat = null, lon = null, year = null }: Placed, lock: boolean) =>
      call<RoomState>('room_pin', { ...args, p_round: round, p_lat: lat, p_lon: lon, p_year: year, p_lock: lock }),
    shot: (round: number, n: number, shot: Shot) =>
      call<RoomState>('room_shot', { ...args, p_round: round, p_n: n, p_shot: shot }),
    say: (body: string) => call<RoomState>('room_say', { ...args, p_body: body }),
    leave: () => call<void>('room_leave', args),
    /** Calls back whenever something changes in the room. Returns a function that stops it. */
    listen(onChange: () => void, onStatus: (live: boolean) => void, onTyping: (typed: Typed) => void) {
      channel = supabase()
        .channel(`room:${code}`)
        .on('broadcast', { event: 'changed' }, onChange)
        .on('broadcast', { event: 'typing' }, ({ payload }) => onTyping(payload as Typed))
        .subscribe((status) => onStatus(status === 'SUBSCRIBED'))
      const mine = channel
      return () => {
        if (channel === mine) channel = null
        void supabase().removeChannel(mine)
      }
    },
    /** Shows the others what is being written. It is not kept anywhere. */
    type(typed: Typed) {
      if (channel?.state === 'joined') void channel.send({ type: 'broadcast', event: 'typing', payload: typed })
    },
  }
}
export type Seat = ReturnType<typeof seatIn>
