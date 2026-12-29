import { expect, test } from 'vitest'
import { placePoints, scorePhoto, squares, yearPoints } from './scoring'

test('the year curve matches the original', () => {
  const table = { 0: 5000, 1: 4966, 2: 4865, 3: 4706, 5: 4260, 7: 3731, 10: 2951, 20: 1324, 50: 272 }
  for (const [years, points] of Object.entries(table)) expect(yearPoints(+years)).toBe(points)
})

test('the place curve is the original one, shrunk to Israel', () => {
  const shrink = 340 / 16250
  // The table counts 50 metres of the first kilometre as free, which moves it by a point.
  const table = { 1: 4978, 25: 4832, 100: 4592, 500: 3770, 1000: 2968, 2000: 1749, 5000: 238 }
  for (const [km, points] of Object.entries(table)) expect(Math.abs(placePoints(+km * shrink + 0.05) - points)).toBeLessThanOrEqual(1)
  expect(placePoints(0.05)).toBe(5000)
})

test('a round adds both parts', () => {
  const answer = { lat: 32.08, lon: 34.78, year: 1950 }
  expect(scorePhoto(answer, answer).points).toBe(10_000)
  const off = scorePhoto({ lat: 31.78, lon: 35.22, year: 1960 }, answer)
  expect(off.yearPoints).toBe(2951)
  expect(off.points).toBe(off.yearPoints + off.placePoints)
})

test('squares go from green to black', () => {
  expect(squares(5000)).toBe('🟩🟩🟩')
  expect(squares(0)).toBe('⬛⬛⬛')
})
