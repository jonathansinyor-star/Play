import { describe, expect, it } from 'vitest'
import { dayNumber, secondsToNextDay } from '../core/daily'
import { DAYS } from './content'
import { distanceKm, districtAt } from './geo'
import { basePercent, MAX_TOTAL, MULTIPLIERS, scoreGuess } from './scoring'

describe('map scoring', () => {
  it('follows the scaled curve', () => {
    expect(basePercent(0)).toBe(100)
    expect(Math.round(basePercent(10))).toBe(90)
    expect(Math.round(basePercent(50))).toBe(60)
    expect(Math.round(basePercent(100))).toBe(36)
    expect(basePercent(345)).toBe(1)
    expect(basePercent(350)).toBe(0)
  })

  const eilat = { name: '', area: '', fact: '', lat: 29.557, lon: 34.95 }

  it('gives a perfect tap full points, tripled in hard rounds', () => {
    expect(scoreGuess(eilat, eilat, 4)).toMatchObject({ percent: 100, points: 300, boost: 0 })
  })

  it('boosts the right district, never above 80', () => {
    const nearby = { lat: 29.8, lon: 34.95 }
    const score = scoreGuess(nearby, eilat, 0)
    expect(score.boostFor).toBe('district')
    expect(score.percent).toBeLessThanOrEqual(80)
    expect(scoreGuess({ lat: 31.25, lon: 34.79 }, eilat, 0).percent).toBeGreaterThanOrEqual(25)
  })

  it('gives no boost at sea', () => {
    expect(scoreGuess({ lat: 32.1, lon: 34.2 }, eilat, 0).boostFor).toBeNull()
  })

  it('counts a tap anywhere inside a large place as a hit', () => {
    const lake = { ...eilat, lat: 32.82, lon: 35.59, radiusKm: 5 }
    expect(scoreGuess({ lat: 32.85, lon: 35.59 }, lake, 0).percent).toBe(100)
  })

  it('adds up to 1,000', () => {
    expect(MULTIPLIERS.reduce((sum, m) => sum + m * 100, 0)).toBe(MAX_TOTAL)
  })
})

describe('content', () => {
  it('has five complete, distinct places inside a district each day', () => {
    for (const day of DAYS) {
      expect(new Set(day.places.map((p) => p.name)).size).toBe(5)
      for (const place of day.places) {
        expect(place.fact.length, place.name).toBeGreaterThan(10)
        const nearDistrict = [0, 0.05, -0.05, 0.12, -0.12].some((d) =>
          districtAt({ lat: place.lat, lon: place.lon + d }),
        )
        expect(nearDistrict, place.name).toBe(true)
        expect(distanceKm(place, { lat: 31.4, lon: 35 }), place.name).toBeLessThan(260)
      }
    }
  })
})

describe('daily clock', () => {
  it('changes at midnight in Israel, not in UTC', () => {
    expect(dayNumber(new Date('2026-12-27T21:59:00Z'))).toBe(1)
    expect(dayNumber(new Date('2026-12-27T22:00:00Z'))).toBe(2)
    expect(secondsToNextDay(new Date('2026-12-27T21:59:00Z'))).toBe(60)
  })
  it('handles summer time', () => {
    expect(dayNumber(new Date('2027-07-01T20:59:00Z')) + 1).toBe(dayNumber(new Date('2027-07-01T21:00:00Z')))
  })
})
