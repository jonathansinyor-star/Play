import districts from './districts.json'

export interface LatLon {
  lat: number
  lon: number
}

type Ring = number[][]
export interface District {
  name: string
  rings: Ring[]
}

const DISTRICTS = districts as Record<string, District>
const EARTH_KM = 6371

export function distanceKm(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLon = (b.lon - a.lon) * rad
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

function inRing({ lat, lon }: LatLon, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[j]
    if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside
  }
  return inside
}

export function districtAt(point: LatLon): District | null {
  return Object.values(DISTRICTS).find((d) => d.rings.some((ring) => inRing(point, ring))) ?? null
}

export type Region = 'north' | 'center' | 'south'

/** Third of the country, for points on land inside a district. */
export function regionAt(point: LatLon): Region | null {
  if (!districtAt(point)) return null
  if (point.lat >= 32.4) return 'north'
  return point.lat >= 31.6 ? 'center' : 'south'
}
