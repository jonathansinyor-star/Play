import { useEffect, useMemo, useRef, useState } from 'react'
import { questionsFor } from '../golf/content'
import { Holes, HoleView } from '../golf/HoleView'
import { regionOf } from '../golf/land'
import { againstPar, golfScores, roomShots } from '../golf/progress'
import { ballAt, holeScore, lengthOf, overPar, PARS, scoreName, strokesOf, type Shot } from '../golf/rules'
import { useVisibleHeight } from '../core/useVisibleHeight'
import { COLORS, Dot, ReadyButton, waitingText, type RoundProps } from './parts'

/** One hole in a room. Everyone gets the same questions and plays at their own pace. */
export default function GolfRound({ state, me, send, onReady, typing, onType }: RoundProps) {
  const { phase, round, game, code, mySeat } = state
  const id = `${code}/${game}`
  const hole = Math.max(0, round - 1)
  const questions = useMemo(() => questionsFor(id, code, Math.max(1, game)), [id, code, game])
  const root = useRef<HTMLDivElement>(null)
  useVisibleHeight(root)

  // Shots show at once and are sent one by one. One that did not arrive is sent again with the next news.
  const roundKey = `${id}/${round}`
  const kept = roomShots(state, mySeat, round)
  const [local, setLocal] = useState<{ key: string; shots: Shot[] }>({ key: roundKey, shots: kept })
  const mine = local.key === roundKey && local.shots.length > kept.length ? local.shots : kept
  const sending = useRef(false)
  useEffect(() => {
    if (phase !== 'guess' || sending.current || mine.length <= kept.length) return
    sending.current = true
    void send((seat) => seat.shot(round, kept.length + 1, mine[kept.length])).then(() => (sending.current = false))
  }, [phase, round, mine, kept.length, send, state])

  if (phase !== 'guess' && phase !== 'reveal') return null
  const length = lengthOf(id, hole)
  const par = PARS[hole]
  const scores = golfScores(state)
  const others = state.players.filter((p) => p.playing && p.seat !== mySeat)
  const friends = others.map((p) => ({
    seat: p.seat,
    name: p.name,
    color: COLORS[p.seat - 1],
    shots: roomShots(state, p.seat, round),
  }))
  const standing = (shots: Shot[]) => {
    const score = holeScore(shots, par)
    if (score !== null) return scoreName(score, par)
    if (phase === 'reveal') return 'הגומה לא הושלמה'
    return `חבטה ${strokesOf(shots) + 1}, נשארו ${Math.abs(length - ballAt(shots))}`
  }

  return (
    <div className="golf-round" ref={root}>
      <HoleView
        round={id}
        hole={hole}
        region={regionOf(id, null)}
        questions={questions[hole]}
        shots={mine}
        before={againstPar((scores[mySeat] ?? []).slice(0, hole))}
        paused={false}
        closed={phase === 'reveal'}
        friends={friends}
        onShot={(shot) => setLocal({ key: roundKey, shots: [...mine, shot] })}
        onType={onType}
      >
        <h3>{phase === 'reveal' ? 'כולם סיימו' : waitingText(state, (p) => p.locked || !p.playing)}</h3>
        <ol className="golf-players">
          {state.players
            .filter((p) => p.playing)
            .map((p) => {
              const shots = p.seat === mySeat ? mine : roomShots(state, p.seat, round)
              const done = scores[p.seat].slice(0, holeScore(shots, par) === null && phase === 'guess' ? hole : round)
              return (
                <li key={p.seat} className={p.here ? '' : 'away'}>
                  <Dot seat={p.seat} />
                  <span className="who">{p.name}</span>
                  <small>{!p.here ? 'לא כאן' : typing[p.seat] && !p.locked ? <bdi>{typing[p.seat]}…</bdi> : standing(shots)}</small>
                  <b>
                    <bdi dir="ltr">{overPar(againstPar(done))}</bdi>
                  </b>
                </li>
              )
            })}
        </ol>
        {phase === 'reveal' && (
          <ReadyButton state={state} me={me} label={round === 5 ? 'לתוצאה הסופית' : 'לגומה הבאה'} onReady={onReady} />
        )}
      </HoleView>
      <Holes hole={hole} scores={(scores[mySeat] ?? []).slice(0, hole)}>
        עם חברים
      </Holes>
      <ul className="rivals" aria-label="החברים">
        {friends.map((f, i) => (
          <li key={f.seat} className={others[i].here ? 'card' : 'card away'}>
            <Dot seat={f.seat} />
            <span className="who">{f.name}</span>
            <small>
              {!others[i].here ? 'לא כאן' : typing[f.seat] && !others[i].locked ? <bdi>{typing[f.seat]}…</bdi> : standing(f.shots)}
            </small>
          </li>
        ))}
      </ul>
    </div>
  )
}
