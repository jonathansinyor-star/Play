import { useCallback, useEffect, useRef, useState } from 'react'
import { named } from './names'
import { RoomError, seatIn, type RoomProblem, type RoomState, type Seat } from './api'

/** Keeps the state of a room fresh, and its clock running between answers from the server. */
export function useRoom(code: string, token: string, first: RoomState | null) {
  const [state, setState] = useState<RoomState | null>(first)
  const [problem, setProblem] = useState<RoomProblem | null>(null)
  const [live, setLive] = useState(false)
  const [deadline, setDeadline] = useState<number | null>(null)
  const [typing, setTyping] = useState<Record<number, string>>({})
  const sent = useRef(0)
  const shown = useRef(0)
  const seat = useRef<Seat>(null!)
  seat.current ??= seatIn(code, token)

  const send = useCallback(async (request: (seat: Seat) => Promise<RoomState>) => {
    const number = ++sent.current
    try {
      const next = await request(seat.current)
      // Answers can arrive out of order. An older one must not undo a newer one.
      if (number < shown.current) return
      shown.current = number
      setState({ ...next, rounds: next.rounds.map(named) })
      setProblem(null)
      setDeadline(next.msLeft === null ? null : performance.now() + next.msLeft)
    } catch (error) {
      const reason = error instanceof RoomError ? error.problem : 'offline'
      if (reason !== 'too_fast') setProblem(reason)
    }
  }, [])
  const refresh = useCallback(() => send((s) => s.state()), [send])

  const lost = problem === 'no_room' || problem === 'no_seat'
  useEffect(() => {
    if (lost) return
    void refresh()
    const stop = seat.current.listen(refresh, setLive, ({ seat, text }) =>
      setTyping((all) => ({ ...all, [seat]: String(text).slice(0, 40) })),
    )
    const wake = () => document.visibilityState === 'visible' && void refresh()
    document.addEventListener('visibilitychange', wake)
    addEventListener('online', wake)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', wake)
      removeEventListener('online', wake)
    }
  }, [refresh, lost])

  // With live messages this only says "still here". Without them it is how news arrives.
  useEffect(() => {
    if (lost) return
    const timer = setInterval(refresh, live ? 8000 : 1500)
    return () => clearInterval(timer)
  }, [refresh, live, lost])

  // The server moves on when somebody asks after the clock has run out.
  const phase = state?.phase
  useEffect(() => {
    if (deadline === null) return
    const extra = phase === 'guess' ? 1100 : 60
    const timer = setTimeout(refresh, Math.max(0, deadline - performance.now()) + extra)
    return () => clearTimeout(timer)
  }, [deadline, phase, refresh])

  const mySeat = state?.mySeat
  const typed = useRef({ text: '', timer: 0 })
  const type = useCallback(
    (text: string) => {
      typed.current.text = text
      // A few times a second is enough, and the last one always goes.
      typed.current.timer ||= window.setTimeout(() => {
        typed.current.timer = 0
        if (mySeat) seat.current.type({ seat: mySeat, text: typed.current.text })
      }, 250)
    },
    [mySeat],
  )

  return { state, problem, deadline, send, typing, type }
}

/** Whole seconds left, counted on this device. */
export function useSecondsLeft(deadline: number | null): number | null {
  const [, tick] = useState(0)
  useEffect(() => {
    if (deadline === null) return
    const timer = setInterval(() => tick((n) => n + 1), 200)
    return () => clearInterval(timer)
  }, [deadline])
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - performance.now()) / 1000))
}
