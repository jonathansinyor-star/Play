import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { shareText } from '../core/share'
import { load, save } from '../core/storage'
import { PrivacyDialog } from '../map/dialogs'
import { kmText, number } from '../map/format'
import { districtAt, type LatLon } from '../map/geo'
import { LoadFailed } from '../map/LoadFailed'
import { MULTIPLIERS } from '../map/scoring'
import { useGlobe } from '../map/useGlobe'
import { closeRooms, inviteLink, openRoom } from './address'
import { createRoom, joinRoom, RoomError, type RoomPlayer, type RoomProblem, type RoomState } from './api'
import { Chat } from './Chat'
import { useRoom, useSecondsLeft } from './useRoom'

/** Colours by seat. Names always stand beside them. */
export const COLORS = ['#ffc53d', '#5fd9f5', '#ff7a7a', '#b5f36b', '#ff9ff3', '#ffffff', '#ff8a4c', '#a9b8ff']
const SEATS = 8

const PROBLEMS: Record<RoomProblem, string> = {
  no_room: 'החדר לא נמצא. אולי הקוד שגוי, או שהחדר נסגר.',
  no_seat: 'המקום שלכם בחדר התפנה. אפשר להצטרף שוב.',
  no_name: 'צריך לכתוב שם.',
  playing: 'כבר משחקים בחדר הזה. נסו שוב כשהמשחק ייגמר.',
  full: 'החדר מלא. יש בו כבר שמונה שחקנים.',
  too_fast: 'רגע, לאט יותר.',
  offline: 'אין חיבור לשרת. בדקו את האינטרנט ונסו שוב.',
}

interface Ticket {
  code: string
  token: string
  state: RoomState | null
}

export function RoomGame({ address }: { address: string }) {
  const [ticket, setTicket] = useState<Ticket | null>(() => {
    const token = address && load<string>(`room.${address}`, '')
    return token ? { code: address, token, state: null } : null
  })
  const [problem, setProblem] = useState<RoomProblem | null>(null)

  const enter = (token: string, state: RoomState) => {
    save(`room.${state.code}`, token)
    setProblem(null)
    setTicket({ code: state.code, token, state })
    openRoom(state.code)
  }
  const lose = useCallback(
    (reason: RoomProblem) => {
      if (address) save(`room.${address}`, '')
      setProblem(reason)
      setTicket(null)
    },
    [address],
  )

  if (ticket && (!address || ticket.code === address)) return <Room key={ticket.token} {...ticket} onLost={lose} />
  return <Door key={address} code={address} problem={problem} onEnter={enter} />
}

function Door(props: { code: string; problem: RoomProblem | null; onEnter: (token: string, state: RoomState) => void }) {
  const [name, setName] = useState(() => load('room.name', ''))
  const [code, setCode] = useState(props.code)
  const [problem, setProblem] = useState(props.problem)
  const [busy, setBusy] = useState(false)
  const [privacy, setPrivacy] = useState(false)

  const go = async (action: () => Promise<{ token: string; state: RoomState }>) => {
    if (!name.trim()) return setProblem('no_name')
    setBusy(true)
    setProblem(null)
    save('room.name', name.trim())
    try {
      const { token, state } = await action()
      props.onEnter(token, state)
    } catch (error) {
      setProblem(error instanceof RoomError ? error.problem : 'offline')
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void go(() => (code ? joinRoom(code, name) : createRoom(name)))
  }

  return (
    <div className="game door">
      <RoomBar />
      <main className="panel">
        <h1>{props.code ? `הוזמנתם לחדר ${props.code}` : 'משחק עם חברים'}</h1>
        <p>חמישה מקומות בישראל, כולם מחפשים ביחד, ומי שצובר הכי הרבה נקודות מנצח. עד שמונה שחקנים, בלי הרשמה.</p>
        <form onSubmit={submit}>
          <label htmlFor="room-name">השם שלכם</label>
          <input
            id="room-name"
            name="name"
            value={name}
            maxLength={16}
            autoComplete="nickname"
            enterKeyHint="go"
            onChange={(e) => setName(e.target.value)}
          />
          {!props.code && (
            <>
              <label htmlFor="room-code">קוד חדר, אם קיבלתם</label>
              <input
                id="room-code"
                name="code"
                className="code-input"
                dir="ltr"
                value={code}
                maxLength={5}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              />
            </>
          )}
          <p className="problem" role="alert">
            {problem && PROBLEMS[problem]}
          </p>
          <button className="primary" disabled={busy}>
            {busy ? 'רגע…' : code ? 'הצטרפות לחדר' : 'פתיחת חדר חדש'}
          </button>
        </form>
        <button className="secondary" onClick={closeRooms}>
          חזרה למפה היומית
        </button>
        <button className="text-link" onClick={() => setPrivacy(true)}>
          פרטיות
        </button>
      </main>
      {privacy && <PrivacyDialog onClose={() => setPrivacy(false)} />}
    </div>
  )
}

function RoomBar({ code, onLeave }: { code?: string; onLeave?: () => void }) {
  return (
    <header className="bar">
      <p className="brand">
        <img src="./favicon.svg" alt="" width="28" height="28" />
        איפה בארץ?
      </p>
      {code && (
        <p className="room-code">
          חדר <bdi>{code}</bdi>
        </p>
      )}
      {onLeave && (
        <button className="leave" onClick={onLeave}>
          יציאה
        </button>
      )}
    </header>
  )
}

function Room({ code, token, state: first, onLost }: Ticket & { onLost: (reason: RoomProblem) => void }) {
  const { state, problem, deadline, send } = useRoom(code, token, first)
  const { stage, card, globe, overlay, status } = useGlobe(() => {})
  const seconds = useSecondsLeft(deadline)
  const [pin, setPin] = useState<LatLon | null>(null)
  const [locking, setLocking] = useState(false)
  const [chat, setChat] = useState(false)
  const [keyboard, setKeyboard] = useState(false)

  useEffect(() => {
    if (problem === 'no_room' || problem === 'no_seat') onLost(problem)
  }, [problem, onLost])

  const phase = state?.phase
  const round = state?.round ?? 0
  const me = state?.players.find((p) => p.seat === state.mySeat)
  const locked = !!me?.locked || locking
  const current = state?.rounds[round - 1]
  const revealed = phase === 'reveal' && current?.guesses ? current : null
  const roundKey = `${state?.game}.${round}.${phase}`

  // A new round starts without a pin, or with the one placed before a reload.
  useEffect(() => {
    setPin(phase === 'guess' ? (state?.myPin ?? null) : null)
    setLocking(false)
    // Only when the round itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey])

  // The camera shows the whole country while guessing, and all pins in the reveal.
  useEffect(() => {
    const view = globe.current
    if (!view || status !== 'ready') return
    const frame = (jump: boolean) => {
      const phone = innerWidth < 720
      const panel = revealed ? card.current : null
      view.setPadding(
        phone
          ? { top: 176, right: 0, left: 0, bottom: panel ? panel.offsetHeight + 24 : 84 }
          : { top: innerHeight < 500 ? 60 : 84, right: 0, left: panel ? panel.offsetWidth + 40 : 0, bottom: 24 },
      )
      const to = revealed
        ? view.viewOf([{ lat: revealed.lat!, lon: revealed.lon! }, ...revealed.guesses!], phone ? 1.4 : 1.5)
        : view.home()
      if (jump) view.jump(to)
      else void view.fly(to, 1300)
    }
    frame(false)
    const refit = () => frame(true)
    addEventListener('resize', refit)
    return () => removeEventListener('resize', refit)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey, status])

  useEffect(() => {
    overlay.current?.set({
      past: [],
      current: null,
      pending: phase === 'guess' ? pin : null,
      pendingColor: COLORS[(state?.mySeat ?? 1) - 1],
      group: revealed && {
        place: { lat: revealed.lat!, lon: revealed.lon! },
        district: districtAt({ lat: revealed.lat!, lon: revealed.lon! }),
        guesses: revealed.guesses!.map((guess) => ({
          guess,
          // More names than this cover each other. The colours in the list tell who is who.
          name: revealed.guesses!.length > 4 ? '' : (state!.players.find((p) => p.seat === guess.seat)?.name ?? ''),
          color: COLORS[guess.seat - 1],
        })),
      },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey, pin, status])

  const drop = useCallback(
    (point: LatLon) => {
      if (phase !== 'guess' || locked || seconds === 0) return
      setPin(point)
      void send((seat) => seat.pin(round, point, false))
    },
    [phase, locked, seconds, round, send],
  )
  useEffect(() => {
    if (globe.current) globe.current.onTap = drop
  }, [drop, globe, status])

  const lock = () => {
    if (!pin || locked) return
    setLocking(true)
    void send((seat) => seat.pin(round, pin, true)).then(() => setLocking(false))
  }

  const onKey = (e: React.KeyboardEvent) => {
    const view = globe.current
    if (!view || e.target !== e.currentTarget) return
    const moves: Record<string, () => void> = {
      ArrowUp: () => view.nudge(0, 0.08),
      ArrowDown: () => view.nudge(0, -0.08),
      ArrowRight: () => view.nudge(0.08, 0),
      ArrowLeft: () => view.nudge(-0.08, 0),
      '+': () => view.nudge(0, 0, 0.8),
      '=': () => view.nudge(0, 0, 0.8),
      '-': () => view.nudge(0, 0, 1.25),
      Enter: () => drop(view.center),
    }
    if (!moves[e.key]) return
    e.preventDefault()
    setKeyboard(true)
    moves[e.key]()
  }

  const leave = () => {
    save(`room.${code}`, '')
    void send(async (seat) => {
      await seat.leave()
      return state!
    })
    closeRooms()
  }

  const crosshair = keyboard && phase === 'guess' && !locked ? globe.current?.centerOnScreen : null
  const ready = () => send((seat) => seat.ready(!me?.ready))
  const talk = state && (
    <Chat messages={state.messages} mySeat={state.mySeat} onSay={(body) => void send((seat) => seat.say(body))} />
  )

  return (
    <div className={`game room room-${phase ?? 'loading'}`}>
      <div
        ref={stage}
        className="stage"
        tabIndex={phase === 'guess' ? 0 : -1}
        role="application"
        aria-label="מפת לוויין של ישראל. חצים מזיזים, פלוס ומינוס משנים מרחק, אנטר מניח סיכה במרכז."
        onKeyDown={onKey}
        onPointerDown={() => setKeyboard(false)}
      />
      <RoomBar code={code} onLeave={leave} />

      {problem === 'offline' && (
        <p className="offline" role="status">
          החיבור נותק. מנסים שוב…
        </p>
      )}
      {(!state || status === 'loading') && (
        <p className="loading" role="status">
          נכנסים לחדר…
        </p>
      )}
      {status === 'failed' && <LoadFailed />}

      {state && phase === 'lobby' && (
        <main className="panel lobby">
          <Lobby state={state} me={me} onReady={ready} />
          {talk}
        </main>
      )}

      {state && phase === 'countdown' && (
        <div className="countdown-card" role="status">
          <p>יוצאים לדרך ביחד</p>
          <strong key={seconds}>{Math.min(3, Math.max(1, seconds ?? 1))}</strong>
        </div>
      )}

      {state && current && (phase === 'guess' || phase === 'reveal') && (
        <>
          <section className="hud">
            <Strip state={state} />
            <h2 className="prompt" aria-live="polite">
              מצאו את {current.name}, <span>{current.area}</span>
            </h2>
            <div className="rounds">
              <span dir="ltr">{round}/5</span>
              {MULTIPLIERS[round - 1] > 1 && <span>ניקוד פי {MULTIPLIERS[round - 1]}</span>}
              {phase === 'guess' && (
                <span className={`clock ${seconds! <= 5 ? 'late' : ''}`} role="timer">
                  נשארו {seconds} שנ׳
                </span>
              )}
            </div>
          </section>
          {crosshair && <div className="crosshair" style={{ left: crosshair.x, top: crosshair.y }} aria-hidden="true" />}
          {phase === 'guess' && (
            <div className="confirm">
              {locked ? (
                <p className="pill">{waitingText(state, (p) => p.locked)}</p>
              ) : pin ? (
                <button className="primary" onClick={lock}>
                  זה כאן
                </button>
              ) : (
                <p className="pill">הקישו איפה שזה לדעתכם</p>
              )}
            </div>
          )}
          {revealed && (
            <div ref={card} className="round-card">
              <p className="fact">{revealed.fact}</p>
              <ol>
                {state.players
                  .filter((p) => p.playing)
                  .map((p) => ({ p, g: revealed.guesses!.find((g) => g.seat === p.seat) }))
                  .sort((a, b) => (b.g?.percent ?? -1) - (a.g?.percent ?? -1))
                  .map(({ p, g }) => (
                    <li key={p.seat}>
                      <Dot seat={p.seat} />
                      <span className="who">{p.name}</span>
                      <small>{g ? kmText(g.km) : 'בלי סיכה'}</small>
                      <b>
                        <bdi dir="ltr">+{g?.points ?? 0}</bdi>
                      </b>
                    </li>
                  ))}
              </ol>
              <ReadyButton
                state={state}
                me={me}
                label={round === 5 ? 'לתוצאה הסופית' : 'למקום הבא'}
                onReady={ready}
              />
            </div>
          )}
          <ChatDrawer open={chat} onToggle={setChat} count={state.messages.length} last={state.messages.at(-1)?.id ?? 0}>
            {talk}
          </ChatDrawer>
        </>
      )}

      {state && phase === 'final' && (
        <main className="panel final">
          <Final state={state} me={me} onReady={ready} onLeave={leave} />
          {talk}
        </main>
      )}
      {phase !== 'final' && phase !== 'lobby' && (
        <p className="credit">
          תצלום: Copernicus Sentinel, NASA. נתוני מפה: <bdi>© OpenStreetMap</bdi>
        </p>
      )}
    </div>
  )
}

function Dot({ seat }: { seat: number }) {
  return <i className="dot" style={{ background: COLORS[seat - 1] }} aria-hidden="true" />
}

const list = new Intl.ListFormat('he', { type: 'conjunction' })
function waitingText(state: RoomState, done: (p: RoomPlayer) => boolean) {
  const names = state.players.filter((p) => p.here && p.seat !== state.mySeat && !done(p)).map((p) => p.name)
  return names.length ? `מחכים ל${names.length > 2 ? `עוד ${names.length} שחקנים` : list.format(names)}` : 'רגע…'
}

function ReadyButton(props: { state: RoomState; me?: RoomPlayer; label: string; onReady: () => void }) {
  const { state, me } = props
  return (
    <button className={me?.ready ? 'secondary waiting' : 'primary'} aria-pressed={!!me?.ready} onClick={props.onReady}>
      {me?.ready ? `קדימה. ${waitingText(state, (p) => p.ready)}` : props.label}
    </button>
  )
}

function Lobby({ state, me, onReady }: { state: RoomState; me?: RoomPlayer; onReady: () => void }) {
  const [copied, setCopied] = useState('')
  const link = inviteLink(state.code)
  const invite = `בואו לשחק איתי ״איפה בארץ?״ ${link}`
  const alone = state.players.length < 2
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied('הקישור הועתק')
    } catch {
      setCopied('לא הצלחנו להעתיק. אפשר לשלוח את הקוד.')
    }
  }
  return (
    <>
      <h1>
        חדר <bdi dir="ltr">{state.code}</bdi>
      </h1>
      <p>חמישה מקומות, 25 שניות לכל אחד. שלושת המקומות האחרונים שווים יותר.</p>
      <div className="invite">
        <a className="primary" href={`https://wa.me/?text=${encodeURIComponent(invite)}`} target="_blank" rel="noreferrer">
          הזמנה בוואטסאפ
        </a>
        <button className="secondary" onClick={copy}>
          העתקת קישור
        </button>
        {'share' in navigator && (
          <button className="secondary" onClick={() => void shareText(invite)}>
            שיתוף
          </button>
        )}
      </div>
      <p className="copied" role="status">
        {copied}
      </p>
      <h2>
        שחקנים <small dir="ltr">{state.players.length}/{SEATS}</small>
      </h2>
      <ul className="seats">
        {state.players.map((p) => (
          <li key={p.seat} className={p.here ? '' : 'away'}>
            <Dot seat={p.seat} />
            <span className="who">
              {p.name}
              {p.seat === state.mySeat && ' (אני)'}
            </span>
            <small>{!p.here ? 'לא כאן' : p.ready ? 'אפשר להתחיל' : 'עוד רגע'}</small>
          </li>
        ))}
        {alone && <li className="empty">מחכים לחבר ראשון</li>}
      </ul>
      {alone ? (
        <p className="hint">אפשר להתחיל כשיש לפחות שני שחקנים.</p>
      ) : (
        <ReadyButton state={state} me={me} label="אפשר להתחיל" onReady={onReady} />
      )}
    </>
  )
}

function Strip({ state }: { state: RoomState }) {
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

function ChatDrawer(props: {
  open: boolean
  onToggle: (open: boolean) => void
  count: number
  last: number
  children: React.ReactNode
}) {
  const { open, last } = props
  const read = useRef(last)
  const [unread, setUnread] = useState(false)
  useEffect(() => {
    if (open) read.current = last
    setUnread(last > read.current)
  }, [open, last])
  return (
    <div className={`drawer ${open ? 'open' : ''}`}>
      <button className="chat-button" aria-expanded={open} onClick={() => props.onToggle(!open)}>
        {open ? 'סגירת הצ׳אט' : 'צ׳אט'}
        {unread && <span className="unread">חדש</span>}
      </button>
      {open && props.children}
    </div>
  )
}

function Final(props: { state: RoomState; me?: RoomPlayer; onReady: () => void; onLeave: () => void }) {
  const { state } = props
  const ranking = useMemo(
    () => state.players.filter((p) => p.playing).sort((a, b) => b.total - a.total || a.seat - b.seat),
    [state.players],
  )
  const [first, second] = ranking
  const winners = ranking.filter((p) => p.total === first?.total)
  const enough = state.players.filter((p) => p.here).length >= 2
  return (
    <>
      <h1>{winners.length > 1 ? `תיקו בין ${list.format(winners.map((p) => p.name))}` : `ניצחון ל${first?.name}`}</h1>
      <p>
        {winners.length > 1 || !second
          ? `${number.format(first?.total ?? 0)} נקודות`
          : `בהפרש של ${number.format(first.total - second.total)} נקודות`}
      </p>
      <ol className="ranking">
        {ranking.map((p) => (
          <li key={p.seat}>
            <span className="rank">{ranking.findIndex((q) => q.total === p.total) + 1}</span>
            <Dot seat={p.seat} />
            <span className="who">{p.name}</span>
            <b>{number.format(p.total)}</b>
          </li>
        ))}
      </ol>
      {enough ? (
        <ReadyButton state={state} me={props.me} label="שוב פעם" onReady={props.onReady} />
      ) : (
        <p className="hint">האחרים יצאו. אפשר להזמין חברים לאותו חדר, או לחזור.</p>
      )}
      <button className="secondary" onClick={props.onLeave}>
        חזרה למפה היומית
      </button>
      <h2>מקום אחר מקום</h2>
      <div className="scores" tabIndex={0} role="region" aria-label="ניקוד לפי מקום">
        <table>
          <thead>
            <tr>
              <th scope="col">מקום</th>
              {ranking.map((p) => (
                <th scope="col" key={p.seat}>
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {state.rounds.map((r) => (
              <tr key={r.name}>
                <th scope="row">{r.name}</th>
                {ranking.map((p) => (
                  <td key={p.seat}>{r.guesses?.find((g) => g.seat === p.seat)?.points ?? 0}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
