import { number } from '../core/format'
import type { RoomPlayer, RoomState, Seat } from './api'

/** Colours by seat. Names always stand beside them. */
export const COLORS = ['#ffc53d', '#5fd9f5', '#ff7a7a', '#b5f36b', '#ff9ff3', '#ffffff', '#ff8a4c', '#a9b8ff']

/** What the shell gives to the part of the room that shows a round. */
export interface RoundProps {
  state: RoomState
  me?: RoomPlayer
  seconds: number | null
  send: (request: (seat: Seat) => Promise<RoomState>) => Promise<void>
  onReady: () => void
  /** What each seat is writing now. */
  typing: Record<number, string>
  onType: (text: string) => void
}

export function Dot({ seat }: { seat: number }) {
  return <i className="dot" style={{ background: COLORS[seat - 1] }} aria-hidden="true" />
}

export const list = new Intl.ListFormat('he', { type: 'conjunction' })
export function waitingText(state: RoomState, done: (p: RoomPlayer) => boolean) {
  const names = state.players.filter((p) => p.here && p.seat !== state.mySeat && !done(p)).map((p) => p.name)
  return names.length ? `מחכים ל${names.length > 2 ? `עוד ${names.length} שחקנים` : list.format(names)}` : 'רגע…'
}

export function ReadyButton(props: { state: RoomState; me?: RoomPlayer; label: string; onReady: () => void }) {
  const { state, me } = props
  return (
    <button className={me?.ready ? 'secondary waiting' : 'primary'} aria-pressed={!!me?.ready} onClick={props.onReady}>
      {me?.ready ? `קדימה. ${waitingText(state, (p) => p.ready)}` : props.label}
    </button>
  )
}

export function Strip({ state }: { state: RoomState }) {
  return (
    <ul className="strip" aria-label="שחקנים">
      {state.players
        .filter((p) => p.playing)
        .map((p) => (
          <li key={p.seat} className={p.here ? '' : 'away'}>
            <Dot seat={p.seat} />
            <span className="who">{p.name}</span>
            <b>{number.format(p.total)}</b>
            {state.phase === 'guess' && p.locked && <small>נעל</small>}
            {!p.here && <small>לא כאן</small>}
          </li>
        ))}
    </ul>
  )
}

export function Clock({ seconds }: { seconds: number | null }) {
  return (
    <span className={`clock ${(seconds ?? 0) <= 5 ? 'late' : ''}`} role="timer">
      נשארו {seconds} שנ׳
    </span>
  )
}
