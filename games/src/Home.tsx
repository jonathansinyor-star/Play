import { useState } from 'react'
import { dateOfDay, dayNumber } from './core/daily'
import { loadStats, type GameName } from './core/stats'
import { loadShots, scoresOf } from './golf/progress'
import { load } from './core/storage'
import { PrivacyDialog } from './core/dialogs'
import { openDaily, openRooms, roomsReady } from './room/address'

const GAMES: { kind: GameName; name: string; about: string; picture: string }[] = [
  {
    kind: 'map',
    name: 'איפה בארץ?',
    about: 'חמישה מקומות בישראל, הקשה אחת לכל אחד, על מפת לוויין בלי שמות.',
    picture: './home/map.webp',
  },
  {
    kind: 'photo',
    name: 'איפה ומתי?',
    about: 'חמישה צילומים מישראל. מסמנים איפה צולמו ובוחרים באיזו שנה.',
    picture: './home/photo.webp',
  },
  {
    kind: 'golf',
    name: 'כמה רחוק?',
    about: 'גולף של מילים, חמש גומות. ככל שהתשובה נדירה יותר, הכדור עף רחוק יותר.',
    picture: './home/golf.webp',
  },
]

/** Finished holes. A hole that was only started counts as a start. */
const golfHoles = (day: number) => {
  const holes = loadShots(day)
  return scoresOf(holes).length || Math.min(1, holes.length)
}

export function Home() {
  const today = dayNumber()
  const [privacy, setPrivacy] = useState(false)
  return (
    <main className="home">
      <header>
        <h1>המשחקים של היום</h1>
        <p>{dateOfDay(today)}. משחק חדש בכל חצות.</p>
      </header>
      <ul>
        {GAMES.map(({ kind, name, about, picture }) => {
          const played = kind === 'golf' ? golfHoles(today) : load<unknown[]>(`${kind}.day.${today}`, []).length
          const { streak, lastDay } = loadStats(kind)
          return (
            <li key={kind}>
              <button className="home-game" onClick={() => openDaily(kind)}>
                <img src={picture} alt="" width="720" height="480" />
                <span className="home-text">
                  <strong>{name}</strong>
                  <span>{about}</span>
                  <b>{played >= 5 ? 'לתוצאה של היום' : played ? 'להמשך המשחק' : 'למשחק של היום'}</b>
                  {streak > 1 && lastDay >= today - 1 && <small>רצף של {streak} ימים</small>}
                </span>
              </button>
              {roomsReady && (
                <button className="secondary" onClick={() => openRooms(kind)}>
                  משחק עם חברים
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <footer>
        <button className="text-link" onClick={() => setPrivacy(true)}>
          פרטיות
        </button>
      </footer>
      {privacy && <PrivacyDialog onClose={() => setPrivacy(false)} />}
    </main>
  )
}
