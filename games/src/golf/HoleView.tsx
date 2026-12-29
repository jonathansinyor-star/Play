import '@fontsource-variable/handjet'
import './golf.css'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { read, type Question, type Reading } from './content'
import { createCourse, type Course } from './course'
import { BEFORE, drawGround, holeOf, PAST, WIDTH, type Region } from './land'
import { play as playSound } from './sound'
import {
  advice,
  ballAt,
  CLOCK,
  GREEN,
  holeScore,
  inRange,
  isPenalty,
  lateShot,
  overPar,
  PARS,
  PICK_UP,
  play,
  rollOf,
  scoreName,
  strokesOf,
  TIERS,
  yardsOf,
  type Shot,
} from './rules'

export interface Friend {
  seat: number
  name: string
  color: string
  shots: Shot[]
  typing?: string
}

const stillness = matchMedia('(prefers-reduced-motion: reduce)')

export function hintFor(left: number): string {
  const { kind, tiers } = advice(left)
  if (kind === 'putt') return 'הכדור ממש ליד הגומה. עכשיו צריך דווקא תשובה נפוצה, כזאת שכולם אומרים.'
  const rarities = tiers.map((tier) => TIERS[tier].rarity)
  const answer = `תשובה ${rarities.join(' או ')}`
  if (kind === 'in') return `נשארו ${left} יארד. ${answer} תיכנס ישר לגומה.`
  if (kind === 'green') return `נשארו ${left} יארד. ${answer} תגיע קרוב לגומה.`
  return `נשארו ${left} יארד. ככל שהתשובה נדירה יותר, הכדור עף רחוק יותר.`
}

function after(shot: Shot, length: number): string {
  if (shot.outcome === 'clock') return 'נגמר הזמן. זו נחשבת חבטה, והנה שאלה חדשה.'
  if (shot.outcome === 'water') return 'הכדור נפל למים. זה עולה עוד חבטה, וחוזרים לאותה נקודה.'
  if (shot.outcome === 'out') return 'הכדור יצא מהמסלול. זה עולה עוד חבטה, וחוזרים לאותה נקודה.'
  if (shot.outcome === 'holed') return 'בפנים!'
  const left = Math.abs(length - shot.to)
  const line = Math.abs(length - shot.from) <= GREEN ? 'התשובה נדירה מדי למרחק כזה, והכדור התגלגל הלאה.' : TIERS[shot.tier].line
  return `${line} ${shot.to > length ? `עברתם את הגומה ב־${left} יארד.` : `נשארו ${left} יארד לגומה.`}`
}

/** One hole on the full screen: the course, what to answer and the way there. */
export function HoleView(props: {
  round: string
  hole: number
  region: Region
  /** One question for every stroke. */
  questions: Question[]
  shots: Shot[]
  /** Over par on the holes before this one. */
  before: number
  paused: boolean
  /** The others have gone on without this player. */
  closed?: boolean
  friends?: Friend[]
  onShot: (shot: Shot) => void
  onType?: (text: string) => void
  /** Shown when the hole is over. */
  children: ReactNode
}) {
  const { round, hole, shots, questions, friends } = props
  const frame = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const pinTag = useRef<HTMLParagraphElement>(null)
  const course = useRef<Course | null>(null)
  const [flatView, setFlatView] = useState(false)
  const land = useMemo(() => holeOf(round, hole, props.region), [round, hole, props.region])
  const ground = useMemo(() => drawGround(land), [land])
  const { length, par } = land

  const at = ballAt(shots)
  const over = holeScore(shots, par) !== null
  const flying = useRef(false)
  const [phase, setPhase] = useState<'intro' | 'aim' | 'fly' | 'over'>(over ? 'over' : shots.length ? 'aim' : 'intro')
  const [stamp, setStamp] = useState<Shot | null>(null)
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  /** What the last answer can still count as, when it was not on the list. */
  const [offer, setOffer] = useState<Reading | null>(null)
  const question = questions[Math.min(shots.length, questions.length - 1)]

  // The course is made once and shows one hole after another.
  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    try {
      course.current = createCourse(canvas, stillness.matches)
    } catch {
      setFlatView(true)
      return
    }
    const box = frame.current!
    box.prepend(canvas)
    const fit = () => course.current?.resize(box.clientWidth, box.clientHeight)
    const watch = new ResizeObserver(fit)
    watch.observe(box)
    fit()
    let timer = 0
    const follow = () => {
      const pin = course.current?.pinOnScreen()
      const tag = pinTag.current
      if (tag) {
        tag.style.visibility = pin ? 'visible' : 'hidden'
        if (pin) tag.style.transform = `translate(${pin.x * box.clientWidth}px, ${pin.y * box.clientHeight}px)`
      }
      timer = requestAnimationFrame(follow)
    }
    follow()
    return () => {
      cancelAnimationFrame(timer)
      watch.disconnect()
      course.current?.dispose()
      canvas.remove()
      course.current = null
    }
  }, [])

  useEffect(() => {
    let gone = false
    course.current?.setHole(land, ground, at)
    setStamp(null)
    setNote('')
    setText('')
    setOffer(null)
    if (over) setPhase('over')
    else if (shots.length) setPhase('aim')
    else {
      setPhase('intro')
      const show = course.current && !stillness.matches ? course.current.intro() : new Promise((r) => setTimeout(r, 1800))
      void show.then(() => !gone && setPhase((now) => (now === 'intro' ? 'aim' : now)))
    }
    return () => {
      gone = true
    }
    // Only a new hole starts over. Shots move the ball by themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [land, ground])

  useEffect(() => {
    if (phase === 'aim' && !props.paused) input.current?.focus({ preventScroll: true })
  }, [phase, shots.length, props.paused])

  const { closed } = props
  useEffect(() => {
    if (closed && !flying.current) setPhase('over')
  }, [closed])

  // Friends' balls, on the hole or on the way to it.
  const others = friends?.map((f) => `${f.color} ${ballAt(f.shots)}`).join()
  useEffect(() => {
    course.current?.setOthers(friends?.map((f) => ({ color: f.color, at: ballAt(f.shots) })) ?? [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [others, land])

  const swing = async (shot: Shot) => {
    if (flying.current) return
    flying.current = true
    const next = [...shots, shot]
    props.onShot(shot)
    props.onType?.('')
    setText('')
    setNote('')
    setOffer(null)
    setStamp(null)
    setPhase('fly')
    playSound(shot.outcome === 'clock' ? 'late' : Math.abs(length - shot.from) <= GREEN ? 'putt' : 'hit')
    if (course.current) await course.current.fly(shot)
    if (shot.outcome === 'holed') playSound('cup')
    if (shot.outcome === 'water' || shot.outcome === 'out') playSound('water')
    setStamp(shot)
    if (shot.outcome !== 'clock') await new Promise((r) => setTimeout(r, 900))
    flying.current = false
    if (holeScore(next, par) !== null) return setPhase('over')
    setPhase('aim')
    void course.current?.aim(ballAt(next))
  }

  const hit = ({ name, tier }: { name: string; tier: number }) =>
    void swing(play(length, at, name, tier, yardsOf(question.text, name, tier), rollOf(question.text, name, tier)))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (phase !== 'aim' || props.paused || !text.trim()) return
    const again = offer?.maybe ?? offer?.own
    if (again) return hit(again)
    const reading = read(question, text)
    if (reading.sure) return hit(reading.sure)
    playSound('no')
    setOffer(reading)
    if (reading.maybe) setNote(`התכוונתם ל״${reading.maybe.name}״? לחצו שוב על ״חבטה״.`)
    else if (reading.own) setNote(`״${reading.own.name}״ לא ברשימה שלנו. בטוחים שזו תשובה נכונה? לחצו שוב על ״חבטה״ והיא תיחשב.`)
    else {
      setNote(`״${text.trim()}״ לא מתאימה לשאלה הזאת. נסו תשובה אחרת.`)
      input.current?.select()
    }
    input.current?.focus({ preventScroll: true })
  }

  const shown = phase === 'fly' && stamp === null ? shots.slice(0, -1) : shots
  const here = ballAt(shown)
  const left = Math.abs(length - here)
  const stroke = strokesOf(shown) + (phase === 'over' ? 0 : 1)
  const score = phase === 'over' ? (holeScore(shots, par) ?? par + PICK_UP) : null
  const total = props.before + (score === null ? 0 : score - par)
  const useful = advice(left).tiers

  return (
    <section className={`hole is-${phase} ${flatView ? 'no-3d' : ''}`} ref={frame} aria-label={`גומה ${hole + 1}`}>
      {flatView && <Overview land={land} ground={ground} at={here} friends={friends} />}
      {!flatView && phase !== 'over' && !(phase === 'fly' && stamp) && (
        <p className="pin-tag" ref={pinTag} aria-hidden="true">
          <bdi>{left}</bdi>
        </p>
      )}

      {phase === 'intro' && (
        <button className="skip" onClick={() => course.current?.skip() ?? setPhase('aim')} autoFocus>
          <span className="card">
            <small>{props.region.name}</small>
            <strong>גומה {hole + 1}</strong>
            <span>
              {length} יארד. היעד: {par} חבטות (פאר {par})
            </span>
            <em>הקישו על המסלול כדי לדלג</em>
          </span>
        </button>
      )}

      {phase !== 'intro' && (
        <>
          <p className="to-pin card">
            לגומה <strong>{left}</strong> <span>יארד</span>
          </p>
          <p className="stroke card">
            <span>
              חבטה <strong>{Math.min(stroke, par + PICK_UP)}</strong>
            </span>
            <small>
              פאר {par}, סך הכול <bdi dir="ltr">{overPar(total)}</bdi>
            </small>
          </p>
          <div className="side-map card">
            <Overview land={land} ground={ground} at={here} friends={friends} />
          </div>
        </>
      )}

      {phase === 'aim' && (
        <>
          <div className="question card">
            <h2>{question.text}</h2>
            <p>{hintFor(left)}</p>
          </div>
          <ul className="clubs card" aria-label="המקלות">
            {TIERS.map((tier, i) => (
              <li key={i} className={useful.includes(i) ? 'useful' : ''} style={{ '--tier': tier.color } as CSSProperties}>
                <b>{tier.rarity}</b>
                <span>{tier.club}</span>
                <bdi dir="ltr">
                  {tier.min}–{tier.max}
                </bdi>
                {useful.includes(i) && <small>{inRange(i, left) || left <= GREEN ? 'ישר לגומה' : 'קרוב לגומה'}</small>}
              </li>
            ))}
          </ul>
        </>
      )}

      {stamp && phase === 'fly' && (
        <div className="stamp card" role="status">
          <Stamp shot={stamp} length={length} />
        </div>
      )}

      {phase === 'aim' && (
        <form className="swing" onSubmit={submit}>
          <p className="feedback" role="status">
            {note ? (
              <span className="note">
                {note}
                {offer?.maybe && offer.own && (
                  <button type="button" onClick={() => hit(offer.own!)}>
                    לא, ספרו את ״{offer.own.name}״
                  </button>
                )}
              </span>
            ) : (
              stamp && <span>{after(stamp, length)}</span>
            )}
          </p>
          <ShotClock
            key={`${hole}.${shots.length}`}
            paused={props.paused}
            onLate={() => void swing(lateShot(at))}
          />
          <input
            ref={input}
            aria-label="תשובה אחת"
            name="answer"
            value={text}
            maxLength={40}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder="כתבו תשובה אחת…"
            onChange={(e) => {
              setText(e.target.value)
              setOffer(null)
              setNote('')
              props.onType?.(e.target.value)
            }}
          />
          <button className="hit">חבטה</button>
        </form>
      )}

      {score !== null && (
        <div className="hole-over card">
          <h2>{scoreName(score, par)}</h2>
          <p>
            {score === par + PICK_UP && shots.at(-1)?.outcome !== 'holed'
              ? `הגעתם ל־${score} חבטות, המספר המרבי לגומה הזאת. ממשיכים הלאה.`
              : `${score === 1 ? 'חבטה אחת' : `${score} חבטות`} בגומה עם פאר ${par}.`}
          </p>
          <ShotList shots={shots} />
          {props.children}
        </div>
      )}
    </section>
  )
}

/** How the holes went so far. */
export function Holes({ hole, scores, children }: { hole: number; scores: number[]; children: ReactNode }) {
  return (
    <p className="holes card">
      <span className="squares" aria-hidden="true">
        {PARS.map((par, i) => (
          <i key={i} className={i === hole ? 'now' : scores[i] === undefined ? '' : scores[i] <= par ? 'good' : 'over'} />
        ))}
      </span>
      {children}, גומה {hole + 1} מתוך 5
    </p>
  )
}

function Stamp({ shot, length }: { shot: Shot; length: number }) {
  const tier = TIERS[shot.tier]
  return (
    <>
      <strong style={{ color: tier?.color ?? '#ff6b84' }}>{tier ? `תשובה ${tier.rarity}` : 'פספוס'}</strong>
      {tier && (
        <span>
          {shot.answer}, {tier.club}, {shot.yards} יארד
        </span>
      )}
      <small>{after(shot, length)}</small>
    </>
  )
}

export function ShotList({ shots }: { shots: Shot[] }) {
  return (
    <ol className="shot-list">
      {shots.map((shot, i) => (
        <li key={i}>
          <i style={{ background: TIERS[shot.tier]?.color ?? '#20272b' }} aria-hidden="true" />
          <b>{shot.answer || 'נגמר הזמן'}</b>
          <small>
            {TIERS[shot.tier]?.rarity}
            {isPenalty(shot) && (shot.outcome === 'water' ? ', למים, עוד חבטה' : ', מחוץ למסלול, עוד חבטה')}
          </small>
        </li>
      ))}
    </ol>
  )
}

/** Counts the seconds for one shot. It stands still while something covers the game. */
function ShotClock({ paused, onLate }: { paused: boolean; onLate: () => void }) {
  const [left, setLeft] = useState(CLOCK)
  const late = useRef(onLate)
  late.current = onLate
  useEffect(() => {
    if (paused) return
    let before = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      const passed = (now - before) / 1000
      before = now
      setLeft((left) => Math.max(0, left - passed))
    }, 100)
    return () => clearInterval(timer)
  }, [paused])
  const done = left === 0
  useEffect(() => {
    if (done) late.current()
  }, [done])
  const seconds = Math.ceil(left)
  return (
    <span className={`shot-clock ${seconds <= 5 ? 'late' : ''}`} role="timer" aria-label={`נשארו ${seconds} שניות`}>
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="18" />
        <circle cx="22" cy="22" r="18" pathLength="1" strokeDasharray={`${left / CLOCK} 1`} />
      </svg>
      <b aria-hidden="true">{seconds}</b>
    </span>
  )
}

/** The hole from above, with everyone's ball. */
function Overview(props: { land: ReturnType<typeof holeOf>; ground: HTMLCanvasElement; at: number; friends?: Friend[] }) {
  const { land, ground } = props
  const url = useMemo(() => ground.toDataURL(), [ground])
  const depth = BEFORE + land.length + PAST
  const top = PAST - 62
  const height = depth - top - 18
  const dot = (at: number) => ({ cx: land.bend(at) + WIDTH / 2, cy: land.length + PAST - at })
  return (
    <svg className="overview" viewBox={`${WIDTH / 2 - 62} ${top} 124 ${height}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <image href={url} width={WIDTH} height={depth} preserveAspectRatio="none" style={{ imageRendering: 'pixelated' }} />
      <path d={`M${dot(land.length).cx} ${dot(land.length).cy}v-26l16 7-16 7`} fill="#f0443e" stroke="#fff" strokeWidth="2.5" />
      {props.friends?.map((f) => (
        <circle key={f.seat} {...dot(ballAt(f.shots))} r="5" fill={f.color} stroke="#10201a" strokeWidth="2" />
      ))}
      <circle {...dot(props.at)} r="6.5" fill="#fff" stroke="#10201a" strokeWidth="2.5" />
    </svg>
  )
}
