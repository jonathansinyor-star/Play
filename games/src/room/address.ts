const url: string | undefined = import.meta.env.VITE_SUPABASE_URL
const key: string | undefined = import.meta.env.VITE_SUPABASE_KEY

/** Where the rooms are kept. The key is Supabase's public one, made to be seen in browsers. */
export const server = url && key ? { url, key } : null
export const roomsReady = server !== null

/** "" for a new room, a code for an existing one, or null outside the rooms. */
export function roomInAddress(): string | null {
  const match = location.hash.match(/^#room(?:-([A-Za-z0-9]{5}))?$/)
  return match && roomsReady ? (match[1] ?? '').toUpperCase() : null
}

export const openRooms = () => {
  location.hash = 'room'
}
export const openRoom = (code: string) => {
  location.hash = `room-${code}`
}
export const closeRooms = () => {
  location.hash = 'today'
}
export const inviteLink = (code: string) => `${location.origin}${location.pathname}#room-${code}`
