import { useEffect, useState } from 'react'
import { MapGame } from './map/MapGame'
import { roomInAddress } from './room/address'
import { RoomGame } from './room/RoomGame'

export function App() {
  const [room, setRoom] = useState(roomInAddress)
  useEffect(() => {
    const follow = () => setRoom(roomInAddress())
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])
  return room === null ? <MapGame /> : <RoomGame address={room} />
}
