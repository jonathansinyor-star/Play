import { useEffect, useState } from 'react'
import type { LatLon } from '../map/geo'
import days from './days.json'

export interface Photo extends LatLon {
  id: string
  year: number
  /** Width divided by height, so the frame is right before the picture arrives. */
  ratio: number
  /** Where it is, as shown in the result. */
  place: string
  caption: string
  credit: string
  license: string
  licenseUrl: string
  source: string
}

/** The written days repeat in order until more are added. */
const fileOf = (day: number) => `./photo-days/${((day - 1) % days.count) + 1}.json`

const loaded = new Map<number, Promise<Photo[]>>()

/** Every day is a file of its own, so a player never downloads the other days. */
export function photosFor(day: number): Promise<Photo[]> {
  let photos = loaded.get(day)
  if (!photos) {
    photos = fetch(fileOf(day)).then((response) => {
      if (!response.ok) throw new Error(`Day ${day}: ${response.status}`)
      return response.json()
    })
    // A failed day is asked for again the next time.
    photos.catch(() => loaded.delete(day))
    loaded.set(day, photos)
  }
  return photos
}

/** The photos of a day, or null until they arrive. */
export function useDay(day: number) {
  const [state, setState] = useState<{ day: number; photos: Photo[] | null; failed: boolean }>({ day, photos: null, failed: false })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    setState({ day, photos: null, failed: false })
    photosFor(day).then(
      (photos) => current && setState({ day, photos, failed: false }),
      () => current && setState({ day, photos: null, failed: true }),
    )
    return () => void (current = false)
  }, [day, attempt])
  const fresh = state.day === day
  return { photos: fresh ? state.photos : null, failed: fresh && state.failed, retry: () => setAttempt((n) => n + 1) }
}

// Both languages show the same photos, so the English site uses the Hebrew site's files.
const PHOTOS: string = import.meta.env.VITE_PHOTOS ?? './photos'
export const photoUrl = (id: string) => `${PHOTOS}/${id}.webp`
