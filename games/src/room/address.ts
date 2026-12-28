const url: string | undefined = import.meta.env.VITE_SUPABASE_URL
const key: string | undefined = import.meta.env.VITE_SUPABASE_KEY

/** Where the rooms are kept. The key is Supabase's public one, made to be seen in browsers. */
export const server = url && key ? { url, key } : null
export const roomsReady = server !== null

/** Off until 0007_cups.sql is on the live server. Then remove it. */
export const cupsReady = roomsReady && import.meta.env.DEV

export type RoomKind = 'map' | 'photo' | 'golf'
export type Address =
  | { page: 'home' | RoomKind }
  /** Without a code it opens a new room of this kind. */
  | { page: 'room'; code: string; kind: RoomKind }
  /** Without a code it opens a new daily competition. */
  | { page: 'cup'; code: string }

export function readAddress(): Address {
  const hash = location.hash.slice(1)
  const room = hash.match(/^room(?:-([A-Za-z0-9]{5}))?$/)
  const fresh = hash.match(/^room-new-(photo|golf)$/)
  if (roomsReady && fresh) return { page: 'room', code: '', kind: fresh[1] as RoomKind }
  if (roomsReady && room) return { page: 'room', code: (room[1] ?? '').toUpperCase(), kind: 'map' }
  const cup = hash.match(/^cup(?:-([A-Za-z0-9]{8}))?$/)
  if (cupsReady && cup) return { page: 'cup', code: (cup[1] ?? '').toUpperCase() }
  return { page: hash === 'photo' || hash === 'golf' ? hash : hash === 'today' ? 'map' : 'home' }
}

const go = (hash: string) => {
  location.hash = hash
}
export const goHome = () => go('')
export const openDaily = (kind: RoomKind) => go(kind === 'map' ? 'today' : kind)
export const openRooms = (kind: RoomKind) => go(kind === 'map' ? 'room' : `room-new-${kind}`)
export const openRoom = (code: string) => go(`room-${code}`)
export const openCup = (code = '') => go(code ? `cup-${code}` : 'cup')
const here = () => `${location.origin}${location.pathname}`
export const inviteLink = (code: string) => `${here()}#room-${code}`
export const cupLink = (code: string) => `${here()}#cup-${code}`
