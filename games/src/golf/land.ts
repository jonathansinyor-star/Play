import { GREEN, hash, lengthOf, PARS, WATER } from './rules'

type Plant = 'cypress' | 'pine' | 'palm' | 'olive' | 'acacia' | 'bush' | 'rock' | 'house'

export interface Region {
  name: string
  sky: [string, string]
  /** Two shades that alternate. */
  rough: [string, string]
  fairway: [string, string]
  green: [string, string]
  sand: string
  water: string
  flower: string
  /** Far hills, from the nearest. The last number is how flat their tops are. */
  hills: { color: string; height: number; flat: number }[]
  /** Open water to one side, as far as the horizon. */
  sea: -1 | 0 | 1
  plants: [Plant, number][]
}

export const REGIONS: Region[] = [
  {
    name: 'חוף השרון',
    sky: ['#4d9fd8', '#f6dfb0'],
    rough: ['#b99a5b', '#a98d4e'],
    fairway: ['#6fae4a', '#629f42'],
    green: ['#93d465', '#87c95a'],
    sand: '#f0dca4',
    water: '#2a86b8',
    flower: '#f5ead0',
    hills: [{ color: '#a08a58', height: 16, flat: 0.2 }],
    sea: -1,
    plants: [['palm', 26], ['bush', 60], ['house', 5], ['rock', 14]],
  },
  {
    name: 'הגליל והכינרת',
    sky: ['#3f8fd0', '#d8efe6'],
    rough: ['#4d8a3a', '#437c33'],
    fairway: ['#69b548', '#5da73f'],
    green: ['#98e06a', '#8bd45f'],
    sand: '#e2cc94',
    water: '#2b74b5',
    flower: '#e5484f',
    hills: [
      { color: '#3f7446', height: 34, flat: 0 },
      { color: '#6b93a0', height: 62, flat: 0.1 },
    ],
    sea: 1,
    plants: [['pine', 34], ['olive', 40], ['cypress', 12], ['bush', 46], ['rock', 20]],
  },
  {
    name: 'הרי ירושלים',
    sky: ['#5a8fcf', '#f4d3a8'],
    rough: ['#7d8a45', '#6f7c3c'],
    fairway: ['#6aa647', '#5e983e'],
    green: ['#96d566', '#89c95b'],
    sand: '#ead6a6',
    water: '#33799e',
    flower: '#d8629a',
    hills: [
      { color: '#5f7440', height: 40, flat: 0 },
      { color: '#8f9a76', height: 66, flat: 0.1 },
    ],
    sea: 0,
    plants: [['cypress', 40], ['pine', 30], ['olive', 34], ['house', 14], ['rock', 34]],
  },
  {
    name: 'מכתש רמון',
    sky: ['#3d86c6', '#f8d59c'],
    rough: ['#c98f52', '#b97f45'],
    fairway: ['#86a94a', '#799b41'],
    green: ['#a5d765', '#98ca5a'],
    sand: '#f2d59a',
    water: '#3a93a8',
    flower: '#f0c14a',
    hills: [
      { color: '#a8633a', height: 46, flat: 0.75 },
      { color: '#c48a68', height: 72, flat: 0.8 },
    ],
    sea: 0,
    plants: [['acacia', 22], ['rock', 70], ['bush', 34]],
  },
  {
    name: 'ים המלח',
    sky: ['#6aa3cf', '#f9d8bd'],
    rough: ['#d3b483', '#c5a574'],
    fairway: ['#7fae52', '#72a048'],
    green: ['#a0d86a', '#93cc5f'],
    sand: '#fbf4e2',
    water: '#3aa6b9',
    flower: '#ffffff',
    hills: [
      { color: '#bf8b5e', height: 36, flat: 0.5 },
      { color: '#b98b93', height: 84, flat: 0.3 },
    ],
    sea: 1,
    plants: [['palm', 40], ['rock', 48], ['bush', 24]],
  },
]

export const regionOf = (round: string, day: number | null) =>
  REGIONS[(day === null ? hash(`${round}/region`) : day - 1) % REGIONS.length]

/** Yards of ground drawn before the tee and past the hole. */
export const BEFORE = 40
export const PAST = 130
export const WIDTH = 220
/** Pixels to a yard in the drawn ground. */
const SCALE = 2

/** A small generator, so that a hole looks the same for everyone. */
export function dice(seed: string) {
  let n = hash(seed)
  return () => {
    n = (n + 0x6d2b79f5) | 0
    let t = Math.imul(n ^ (n >>> 15), 1 | n)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Hole {
  round: string
  hole: number
  par: number
  length: number
  region: Region
  /** How far the middle of the hole is from the straight line, at this distance from the tee. */
  bend: (at: number) => number
  bunkers: { x: number; at: number; r: number }[]
}

export function holeOf(round: string, hole: number, region: Region): Hole {
  const length = lengthOf(round, hole)
  const roll = dice(`${round}/${hole}/shape`)
  const size = (8 + roll() * 16) * (roll() < 0.5 ? -1 : 1) * (length / 300)
  const waves = PARS[hole] === 3 ? 1 : 1 + roll()
  const bend = (at: number) => {
    const t = Math.min(1, Math.max(0, at / length))
    return size * Math.sin(t * Math.PI * waves)
  }
  const bunkers = Array.from({ length: 3 + Math.floor(roll() * 3) }, (_, i) => {
    const side = i % 2 ? -1 : 1
    const at = i < 2 ? length + (roll() - 0.4) * 24 : length * (0.35 + roll() * 0.4)
    const r = 5 + roll() * 4
    return { x: bend(at) + side * ((i < 2 ? GREEN : 21) + r * 0.7), at, r }
  })
  return { round, hole, par: PARS[hole], length, region, bend, bunkers }
}

/** The hole from above, tee at the bottom. It covers the 3D ground and is also the small map. */
export function drawGround(hole: Hole): HTMLCanvasElement {
  const { length, region, bend, bunkers } = hole
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * SCALE
  const depth = BEFORE + length + PAST
  canvas.height = depth * SCALE
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(canvas.width, canvas.height)
  const roll = dice(`${hole.round}/${hole.hole}/grass`)
  const rgb = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  const rough = region.rough.map(rgb)
  const fairway = region.fairway.map(rgb)
  const green = region.green.map(rgb)
  const [sand, water, flower] = [region.sand, region.water, region.flower].map(rgb)
  const shore = region.sand
  const beach = rgb(shore)

  for (let py = 0; py < canvas.height; py++) {
    const at = length + PAST - py / SCALE
    const middle = bend(at)
    for (let px = 0; px < canvas.width; px++) {
      const x = px / SCALE - WIDTH / 2
      const noise = roll()
      const across = Math.abs(x - middle)
      const fromPin = Math.hypot(x - bend(length), at - length)
      const wobble = Math.sin(at * 0.13 + x * 0.05) * 1.6 + noise * 1.2
      let color = rough[(noise * 7 + Math.sin(x * 0.21) + Math.sin(at * 0.17) > 3.6 ? 1 : 0)]
      if (noise > 0.9965) color = flower
      const edge = 17 + Math.sin(at * 0.045) * 4 + wobble
      if (at > 22 && at < length - 6 && across < edge) color = fairway[Math.floor(at / 9) % 2]
      if (Math.abs(x - middle) < 6 && Math.abs(at) < 7) color = green[Math.floor(x + 50) % 2]
      if (fromPin < GREEN + 4 + noise) color = fairway[0]
      if (fromPin < GREEN - 3) color = green[(Math.floor(x / 4) + Math.floor(at / 4) + 400) % 2]
      for (const b of bunkers)
        if (Math.hypot((x - b.x) * 0.8, at - b.at) + noise * 0.8 < b.r && fromPin > GREEN - 3) color = sand
      const wet = at - length - WATER + Math.sin(x * 0.08) * 3
      if (wet > -4 + noise) color = beach
      if (wet > 0) color = noise > 0.985 ? [220, 240, 245] : water
      if (region.sea) {
        const out = x * region.sea - 74 - Math.sin(at * 0.05) * 5
        if (out > -7 + noise * 2) color = beach
        if (out > 0) color = noise > 0.985 ? [220, 240, 245] : water
      }
      const i = (py * canvas.width + px) * 4
      image.data[i] = color[0]
      image.data[i + 1] = color[1]
      image.data[i + 2] = color[2]
      image.data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}
