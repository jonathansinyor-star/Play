import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { PrivacyDialog } from '../core/dialogs'
import { number } from '../core/format'
import { shareText } from '../core/share'
import type { GameName } from '../core/stats'
import { load, save } from '../core/storage'
import { cupLink, goHome, openCup, openDaily } from '../room/address'
import { call, RoomError, type RoomProblem } from '../room/api'
import { forgetCup, myCups, saveCup, sendTo, type CupMember, type CupState } from './cups'
import './cup.css'

const GAMES: { kind: GameName; short: string; name: string }[] = [
  { kind: 'map', short: 'מפה', name: 'איפה בארץ?' },
  { kind: 'photo', short: 'צילום', name: 'איפה ומתי?' },
  { kind: 'golf', short: 'גולף', name: 'כמה רחוק?' },
]
const VIEWS = { today: 'היום', yesterday: 'אתמול', week: 'השבוע', total: 'מההתחלה' }
type View = keyof typeof VIEWS

const PROBLEMS: Partial<Record<RoomProblem, string>> = {
  no_room: 'התחרות לא נמצאה. אולי הקישור נקטע בדרך.',
  no_name: 'צריך לכתוב שם.',
  full: 'התחרות מלאה.',
}
const problemText = (problem: RoomProblem) => PROBLEMS[problem] ?? 'אין חיבור לשרת. בדקו את האינטרנט ונסו שוב.'
const problemOf = (error: unknown): RoomProblem => (error instanceof RoomError ? error.problem : 'offline')

const titleOf = (cup: { name: string }) => cup.name || 'התחרות היומית'

interface Entry {
  token: string
  state: CupState
}

/** The daily competition: everyone plays alone, whenever they like, and one table adds it up. */
export function Cup({ code }: { code: string }) {
  const [privacy, setPrivacy] = useState(false)
  return (
    <main className="cup">
      <nav>
        <button className="text-link" onClick={goHome}>
          כל המשחקים
        </button>
        <button className="text-link" onClick={() => setPrivacy(true)}>
          פרטיות
        </button>
      </nav>
      {code ? <Table code={code} /> : <NewCup />}
      {privacy && <PrivacyDialog onClose={() => setPrivacy(false)} />}
    </main>
  )
}

function NewCup() {
  const [title, setTitle] = useState('')
  return (
    <>
      <h1>תחרות יומית עם חברים</h1>
      <p className="lead">כל אחד משחק את משחקי היום מתי שנוח, והתוצאות מצטברות בטבלה אחת. מצטרפים בקישור, בלי קוד ובלי הרשמה.</p>
      <NameForm
        action="פתיחת התחרות"
        enter={(name) => call<Entry>('cup_create', { p_title: title, p_name: name })}
        onEnter={({ state }) => openCup(state.code)}
      >
        <label htmlFor="cup-title">שם לתחרות, אם רוצים</label>
        <input id="cup-title" value={title} maxLength={30} autoComplete="off" onChange={(e) => setTitle(e.target.value)} />
      </NameForm>
    </>
  )
}

function NameForm(props: {
  action: string
  enter: (name: string) => Promise<Entry>
  onEnter: (entry: Entry) => void
  children?: ReactNode
}) {
  const [name, setName] = useState(() => load('room.name', ''))
  const [problem, setProblem] = useState<RoomProblem | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setProblem('no_name')
    setBusy(true)
    setProblem(null)
    save('room.name', name.trim())
    try {
      const entry = await props.enter(name)
      saveCup({ code: entry.state.code, name: entry.state.name, token: entry.token })
      props.onEnter(entry)
    } catch (error) {
      setProblem(problemOf(error))
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      <label htmlFor="cup-name">השם שלכם</label>
      <input
        id="cup-name"
        value={name}
        maxLength={16}
        autoComplete="nickname"
        enterKeyHint="go"
        onChange={(e) => setName(e.target.value)}
      />
      {props.children}
      <p className="problem" role="alert">
        {problem && problemText(problem)}
      </p>
      <button className="primary" disabled={busy}>
        {busy ? 'רגע…' : props.action}
      </button>
    </form>
  )
}

function Table({ code }: { code: string }) {
  const [mine, setMine] = useState(() => myCups().find((cup) => cup.code === code))
  const [state, setState] = useState<CupState | null>(null)
  const [problem, setProblem] = useState<RoomProblem | null>(null)
  const [view, setView] = useState<View>('today')

  const refresh = useCallback(async () => {
    try {
      setState(mine ? await sendTo(mine) : await call<CupState>('cup_state', { p_code: code }))
      setProblem(null)
    } catch (error) {
      const reason = problemOf(error)
      setProblem(reason)
      if (reason === 'no_room' || reason === 'no_seat') forgetCup(code)
      if (reason === 'no_seat') setMine(undefined)
    }
  }, [code, mine])

  useEffect(() => {
    void refresh()
    const look = () => document.visibilityState === 'visible' && void refresh()
    const timer = setInterval(look, 30_000)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [refresh])

  if (!state)
    return problem ? (
      <>
        <h1>תחרות יומית</h1>
        <p className="problem" role="alert">
          {problemText(problem)}
        </p>
        <button className="secondary" onClick={() => (problem === 'no_room' ? openCup() : void refresh())}>
          {problem === 'no_room' ? 'פתיחת תחרות חדשה' : 'לנסות שוב'}
        </button>
      </>
    ) : (
      <div className="cup-loading" role="status" aria-label="טוענים את הטבלה">
        <i />
        <i />
        <i />
        <i />
      </div>
    )

  const me = state.members.find((m) => m.me)
  const played = (kind: GameName) => me?.recent.find((r) => r.kind === kind && r.day === state.today)
  const leave = async () => {
    try {
      if (mine) await call('cup_leave', { p_code: code, p_token: mine.token })
      forgetCup(code)
      goHome()
    } catch (error) {
      setProblem(problemOf(error))
    }
  }

  return (
    <>
      <h1>{titleOf(state)}</h1>
      {!me && (
        <section className="cup-join">
          <p className="lead">הוזמנתם לתחרות יומית. כתבו שם, שחקו מתי שנוח, והתוצאות שלכם ייכנסו לטבלה.</p>
          <NameForm
            action="הצטרפות לתחרות"
            enter={(name) => call<Entry>('cup_join', { p_code: code, p_name: name })}
            onEnter={(entry) => {
              setMine({ code, name: entry.state.name, token: entry.token })
              setState(entry.state)
            }}
          />
          <button className="text-link" onClick={goHome}>
            רק לשחק לבד
          </button>
        </section>
      )}
      {me && (
        <ul className="cup-games">
          {GAMES.map(({ kind, name }) => (
            <li key={kind}>
              <button className={played(kind) ? 'done' : ''} onClick={() => openDaily(kind)}>
                <b>{name}</b>
                <span>{played(kind) ? 'שיחקתם היום' : 'לשחק עכשיו'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="cup-views" role="group" aria-label="איזו טבלה להציג">
        {(Object.keys(VIEWS) as View[]).map((key) => (
          <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>
            {VIEWS[key]}
          </button>
        ))}
      </div>
      <Standings state={state} view={view} />
      <p className="cup-rule">בכל משחק ובכל יום: נקודה אחת על ההשתתפות, ועוד נקודה על כל מי שעקפתם.</p>
      {problem && (
        <p className="problem" role="status">
          {problemText(problem)}
        </p>
      )}
      {me && <Invite state={state} />}
      {me && <Leave onLeave={leave} />}
    </>
  )
}

const dayPoints = (member: CupMember, day: number) =>
  member.recent.filter((r) => r.day === day).reduce((sum, r) => sum + r.points, 0)

function Standings({ state, view }: { state: CupState; view: View }) {
  const day = view === 'today' ? state.today : view === 'yesterday' ? state.today - 1 : null
  const rows = state.members
    .map((m) => ({ m, points: day !== null ? dayPoints(m, day) : view === 'week' ? m.week : m.total }))
    .sort((a, b) => b.points - a.points)
  const cell = (m: CupMember, kind: GameName) => {
    const result = m.recent.find((r) => r.kind === kind && r.day === day)
    return result ? number.format(result.total) : <span aria-label="עוד לא">–</span>
  }
  return (
    <table className="cup-table">
      <thead>
        <tr>
          <th scope="col">שם</th>
          {day !== null ? (
            GAMES.map((g) => (
              <th key={g.kind} scope="col">
                {g.short}
              </th>
            ))
          ) : view === 'total' ? (
            <th scope="col">ימי משחק</th>
          ) : null}
          <th scope="col">נקודות</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ m, points }) => (
          <tr key={m.id} className={m.me ? 'me' : ''}>
            <th scope="row">
              <span>
                <b>{points ? 1 + rows.filter((r) => r.points > points).length : ''}</b>
                <bdi>{m.name}</bdi>
              </span>
            </th>
            {day !== null ? GAMES.map((g) => <td key={g.kind}>{cell(m, g.kind)}</td>) : view === 'total' ? <td>{m.days}</td> : null}
            <td className="points">{number.format(points)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Invite({ state }: { state: CupState }) {
  const [copied, setCopied] = useState('')
  const link = cupLink(state.code)
  const invite = `בואו להתחרות איתי כל יום ב״${titleOf(state)}״ ${link}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied('הקישור הועתק')
    } catch {
      setCopied(link)
    }
  }
  return (
    <section>
      <h2>להזמין חברים</h2>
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
    </section>
  )
}

function Leave({ onLeave }: { onLeave: () => void }) {
  const [sure, setSure] = useState(false)
  if (!sure)
    return (
      <button className="text-link" onClick={() => setSure(true)}>
        יציאה מהתחרות
      </button>
    )
  return (
    <section className="cup-leave">
      <p>השם והתוצאות שלכם יימחקו מהטבלה. אי אפשר לשחזר אותם.</p>
      <button className="secondary" onClick={onLeave}>
        למחוק ולצאת
      </button>
      <button className="secondary" onClick={() => setSure(false)} autoFocus>
        להישאר
      </button>
    </section>
  )
}
