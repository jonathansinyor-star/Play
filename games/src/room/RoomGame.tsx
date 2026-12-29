import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { golfScores, sum } from '../golf/progress'
import { PARS } from '../golf/rules'
import { PrivacyDialog } from '../core/dialogs'
import { number } from '../core/format'
import { shareText } from '../core/share'
import { load, save } from '../core/storage'
import { inviteLink, openDaily, openRoom, type RoomKind } from './address'
import { createRoom, joinRoom, RoomError, type RoomPlayer, type RoomProblem, type RoomState } from './api'
import { Chat } from './Chat'
import { COLORS, Dot, list, ReadyButton } from './parts'
import { useRoom, useSecondsLeft } from './useRoom'

const MapRound = lazy(() => import('./MapRound'))
const PhotoRound = lazy(() => import('./PhotoRound'))
const GolfRound = lazy(() => import('./GolfRound'))
const ROUNDS = { map: MapRound, photo: PhotoRound, golf: GolfRound }

const GAMES: Record<RoomKind, { name: string; icon: string; about: string; rules: string }> = {
  map: {
    name: 'איפה בארץ?',
    icon: './favicon.svg',
    about: 'חמישה מקומות בישראל, כולם מחפשים ביחד, ומי שצובר הכי הרבה נקודות מנצח.',
    rules: 'חמישה מקומות, 25 שניות לכל אחד. שלושת המקומות האחרונים שווים יותר.',
  },
  photo: {
    name: 'איפה ומתי?',
    icon: './photo.svg',
    about: 'חמישה צילומים מישראל, כולם מנחשים ביחד איפה ומתי, ומי שצובר הכי הרבה נקודות מנצח.',
    rules: 'חמישה צילומים, 60 שניות לכל אחד. עד 5,000 נקודות על המקום ועד 5,000 על השנה.',
  },
  golf: {
    name: 'כמה רחוק?',
    icon: './golf.svg',
    about: 'חמש גומות עם אותן שאלות לכולם. ככל שהתשובה נדירה יותר, הכדור עף רחוק יותר. מי שמסיים בהכי מעט חבטות מנצח.',
    rules: 'חמש גומות, 25 שניות לכל חבטה. כל אחד משחק בקצב שלו ורואה את החבטות של האחרים.',
  },
}
const seatsOf = (kind: RoomKind) => (kind === 'golf' ? 4 : COLORS.length)

const PROBLEMS: Record<RoomProblem, string> = {
  no_room: 'החדר לא נמצא. אולי הקוד שגוי, או שהחדר נסגר.',
  no_seat: 'המקום שלכם בחדר התפנה. אפשר להצטרף שוב.',
  no_name: 'צריך לכתוב שם.',
  playing: 'כבר משחקים בחדר הזה. נסו שוב כשהמשחק ייגמר.',
  full: 'החדר מלא.',
  too_fast: 'רגע, לאט יותר.',
  offline: 'אין חיבור לשרת. בדקו את האינטרנט ונסו שוב.',
}

interface Ticket {
  code: string
  token: string
  state: RoomState | null
}

export function RoomGame({ address, kind }: { address: string; kind: RoomKind }) {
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
  return <Door key={address + kind} code={address} kind={kind} problem={problem} onEnter={enter} />
}

function Door(props: {
  code: string
  kind: RoomKind
  problem: RoomProblem | null
  onEnter: (token: string, state: RoomState) => void
}) {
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
    void go(() => (code ? joinRoom(code, name) : createRoom(name, props.kind)))
  }

  return (
    <div className={`game door ${props.code ? '' : `kind-${props.kind}`}`}>
      <RoomBar kind={props.code ? undefined : props.kind} />
      <main className="panel">
        <h1>{props.code ? `הוזמנתם לחדר ${props.code}` : 'משחק עם חברים'}</h1>
        <p>{props.code
            ? 'כתבו שם ומצטרפים, בלי הרשמה.'
            : `${GAMES[props.kind].about} עד ${props.kind === 'golf' ? 'ארבעה' : 'שמונה'} שחקנים, בלי הרשמה.`}</p>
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
        <button className="secondary" onClick={() => openDaily(props.kind)}>
          חזרה למשחק היומי
        </button>
        <button className="text-link" onClick={() => setPrivacy(true)}>
          פרטיות
        </button>
      </main>
      {privacy && <PrivacyDialog onClose={() => setPrivacy(false)} />}
    </div>
  )
}

function RoomBar({ kind, code, onLeave }: { kind?: RoomKind; code?: string; onLeave?: () => void }) {
  return (
    <header className="bar">
      <p className="brand">
        <img src={kind ? GAMES[kind].icon : './favicon.svg'} alt="" width="28" height="28" />
        {kind ? GAMES[kind].name : 'משחקי היום'}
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
  const { state, problem, deadline, send, typing, type } = useRoom(code, token, first)
  const seconds = useSecondsLeft(deadline)
  const [chat, setChat] = useState(false)

  useEffect(() => {
    if (problem === 'no_room' || problem === 'no_seat') onLost(problem)
  }, [problem, onLost])

  const phase = state?.phase
  const me = state?.players.find((p) => p.seat === state.mySeat)
  const leave = () => {
    save(`room.${code}`, '')
    void send(async (seat) => {
      await seat.leave()
      return state!
    })
    openDaily(state?.kind ?? 'map')
  }
  const ready = () => void send((seat) => seat.ready(!me?.ready))
  const talk = state && (
    <Chat messages={state.messages} mySeat={state.mySeat} onSay={(body) => void send((seat) => seat.say(body))} />
  )
  const Round = ROUNDS[state?.kind ?? 'map']

  return (
    <div className={`game room room-${phase ?? 'loading'} kind-${state?.kind}`}>
      {state && (
        <Suspense fallback={null}>
          <Round state={state} me={me} seconds={seconds} send={send} onReady={ready} typing={typing} onType={type} />
        </Suspense>
      )}
      <RoomBar kind={state?.kind} code={code} onLeave={leave} />

      {problem === 'offline' && (
        <p className="offline" role="status">
          החיבור נותק. מנסים שוב…
        </p>
      )}
      {!state && (
        <p className="loading" role="status">
          נכנסים לחדר…
        </p>
      )}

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

      {state && (phase === 'guess' || phase === 'reveal') && (
        <ChatDrawer open={chat} onToggle={setChat} last={state.messages.at(-1)?.id ?? 0}>
          {talk}
        </ChatDrawer>
      )}

      {state && phase === 'final' && (
        <main className="panel final">
          <Final state={state} me={me} onReady={ready} onLeave={leave} />
          {talk}
        </main>
      )}
    </div>
  )
}

function Lobby({ state, me, onReady }: { state: RoomState; me?: RoomPlayer; onReady: () => void }) {
  const [copied, setCopied] = useState('')
  const link = inviteLink(state.code)
  const invite = `בואו לשחק איתי ״${GAMES[state.kind].name}״ ${link}`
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
      <p>{GAMES[state.kind].rules}</p>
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
        שחקנים <small dir="ltr">{state.players.length}/{seatsOf(state.kind)}</small>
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

function ChatDrawer(props: {
  open: boolean
  onToggle: (open: boolean) => void
  last: number
  children: ReactNode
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
  const golf = state.kind === 'golf'
  const { ranking, holes } = useMemo(() => {
    const holes = state.kind === 'golf' ? golfScores(state) : null
    const ranking = state.players
      .filter((p) => p.playing)
      .map((p) => (holes ? { ...p, total: sum(holes[p.seat]) } : p))
      .sort((a, b) => (holes ? a.total - b.total : b.total - a.total) || a.seat - b.seat)
    return { ranking, holes }
  }, [state])
  const unit = golf ? 'חבטות' : 'נקודות'
  const [first, second] = ranking
  const winners = ranking.filter((p) => p.total === first?.total)
  const enough = state.players.filter((p) => p.here).length >= 2
  return (
    <>
      <h1>{winners.length > 1 ? `תיקו בין ${list.format(winners.map((p) => p.name))}` : `ניצחון ל${first?.name}`}</h1>
      <p>
        {winners.length > 1 || !second
          ? `${number.format(first?.total ?? 0)} ${unit}`
          : `בהפרש של ${golf && second.total - first.total === 1 ? 'חבטה אחת' : `${number.format(Math.abs(first.total - second.total))} ${unit}`}`}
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
        חזרה למשחק היומי
      </button>
      <h2>{golf ? 'גומה אחר גומה' : 'סיבוב אחר סיבוב'}</h2>
      <div className="scores" tabIndex={0} role="region" aria-label="ניקוד לפי סיבוב">
        <table>
          <thead>
            <tr>
              <th scope="col">{golf ? 'גומה' : state.kind === 'photo' ? 'צילום' : 'מקום'}</th>
              {ranking.map((p) => (
                <th scope="col" key={p.seat}>
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {holes &&
              PARS.map((par, i) => (
                <tr key={i}>
                  <th scope="row">
                    {i + 1}, פאר {par}
                  </th>
                  {ranking.map((p) => (
                    <td key={p.seat}>{holes[p.seat][i]}</td>
                  ))}
                </tr>
              ))}
            {state.rounds.map((r, i) => (
              <tr key={i}>
                <th scope="row">{r.year ? `${r.name}, ${r.year}` : r.name}</th>
                {ranking.map((p) => (
                  <td key={p.seat}>{number.format(r.guesses?.find((g) => g.seat === p.seat)?.points ?? 0)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
