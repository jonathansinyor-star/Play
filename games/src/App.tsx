import { lazy, Suspense, useEffect, useState } from 'react'
import { Home } from './Home'
import { readAddress } from './room/address'

const MapGame = lazy(() => import('./map/MapGame').then((m) => ({ default: m.MapGame })))
const PhotoGame = lazy(() => import('./photo/PhotoGame').then((m) => ({ default: m.PhotoGame })))
const RoomGame = lazy(() => import('./room/RoomGame').then((m) => ({ default: m.RoomGame })))

const TITLES = { home: 'משחקי היום', map: 'איפה בארץ?', photo: 'איפה ומתי?', room: 'משחק עם חברים' }

export function App() {
  const [address, setAddress] = useState(readAddress)
  useEffect(() => {
    const follow = () => setAddress(readAddress())
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])
  useEffect(() => {
    document.title = TITLES[address.page]
  }, [address.page])

  if (address.page === 'home') return <Home />
  return (
    <Suspense fallback={<p className="loading" role="status">טוענים…</p>}>
      {address.page === 'map' && <MapGame />}
      {address.page === 'photo' && <PhotoGame />}
      {address.page === 'room' && <RoomGame address={address.code} kind={address.kind} />}
    </Suspense>
  )
}
