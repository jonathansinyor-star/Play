import { useEffect, useState } from 'react'
import { dateOfDay, dayNumber } from './core/daily'
import { loadStats, type GameName } from './core/stats'
import { loadShots, scoresOf } from './golf/progress'
import { CupLinks } from './cup/CupLinks'
import { myCups, sendResults } from './cup/cups'
import { load } from './core/storage'
import { loadGuesses } from './map/progress'
import { PrivacyDialog } from './core/dialogs'
import { openDaily, openRooms, cupsReady, roomsReady } from './room/address'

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
  useEffect(() => void sendResults(), [])
  return (
    <main className="home">
      <header>
        <h1>המשחקים של היום</h1>
        <p>{dateOfDay(today)}. משחק חדש בכל חצות, בלי הרשמה.</p>
      </header>
      <ul>
        {GAMES.map(({ kind, name, about, picture }) => {
          const played = kind === 'golf' ? golfHoles(today) : (kind === 'map' ? loadGuesses(today) : load<unknown[]>(`photo.day.${today}`, [])).length
          const { streak, lastDay } = loadStats(kind)
          return (
            <li key={kind}>
              <button className="home-game" onClick={() => openDaily(kind)}>
                <img src={picture} alt="" width="720" height="480" />
                <span className="home-text">
                  <strong>{name}</strong>
                  <span>{about}</span>
                  <b>{played >= 5 ? 'לתוצאה של היום' : played ? 'להמשך המשחק' : 'לשחק עכשיו'}</b>
                  {streak > 1 && lastDay >= today - 1 && <small>רצף של {streak} ימים</small>}
                </span>
              </button>
              {roomsReady && (
                <button className="home-friends" onClick={() => openRooms(kind)}>
                  חדר עם חברים, באותו זמן
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {cupsReady && (
        <section className="home-cup">
          <div>
            <h2>{myCups().length ? 'התחרות היומית שלכם' : 'להתחרות עם חברים, כל יום'}</h2>
            <p>כל אחד משחק לבד מתי שנוח, והתוצאות מצטברות בטבלה אחת. מצטרפים בקישור.</p>
          </div>
          <CupLinks />
        </section>
      )}
      <footer>
        <button className="text-link" onClick={() => setPrivacy(true)}>
          פרטיות
        </button>
        <a className="text-link" href="./en/" lang="en" dir="ltr">
          English
        </a>
      </footer>
      {privacy && <PrivacyDialog onClose={() => setPrivacy(false)} />}
    </main>
  )
}
