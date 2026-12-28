import { openCup, roomsReady } from '../room/address'
import { myCups } from './cups'

/** The way to the player's daily competitions, or to a first one. */
export function CupLinks({ className = 'secondary' }: { className?: string }) {
  if (!roomsReady) return null
  const cups = myCups()
  if (!cups.length)
    return (
      <button className={className} onClick={() => openCup()}>
        תחרות יומית עם חברים
      </button>
    )
  return cups.map((cup) => (
    <button key={cup.code} className={className} onClick={() => openCup(cup.code)}>
      לטבלה של {cup.name || 'התחרות היומית'}
    </button>
  ))
}
