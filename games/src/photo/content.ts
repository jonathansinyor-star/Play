import type { LatLon } from '../map/geo'
import days from './days.json'
import photos from './photos.json'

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

const PHOTOS = new Map((photos as Photo[]).map((photo) => [photo.id, photo]))
export const DAYS = days as string[][]

/** The written days repeat in order until more are added. */
export const photosFor = (day: number): Photo[] => DAYS[(day - 1) % DAYS.length].map((id) => PHOTOS.get(id)!)

export const photoUrl = (id: string) => `./photos/${id}.webp`
