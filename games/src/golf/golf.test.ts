import { describe, expect, it } from 'vitest'
import { CYCLE, indexFor, QUESTIONS, questionsFor, read } from './content'
import { find, indexOf } from './match'
import { advice, ballAt, holeScore, lateShot, lengthOf, PARS, play, strokesOf, TIERS, yardsOf } from './rules'

const shot = (length: number, from: number, tier: number, yards: number, roll = 6) => play(length, from, 'x', tier, yards, roll)

describe('golf rules', () => {
  it('drops the ball when the club reaches the hole, with four yards of grace', () => {
    expect(shot(284, 0, 4, 262)).toMatchObject({ to: 284, outcome: 'holed' })
    expect(shot(256, 0, 4, 262).outcome).toBe('holed')
    expect(shot(255, 0, 4, 262)).toMatchObject({ to: 262, outcome: 'green' })
    expect(shot(300, 250, 0, 42).outcome).toBe('holed')
  })
  it('lets only the obvious answer drop on the green', () => {
    expect(shot(250, 230, 0, 50).outcome).toBe('holed')
    expect(shot(250, 230, 2, 150, 10)).toMatchObject({ to: 260, outcome: 'green' })
    expect(shot(250, 260, 1, 100, 6)).toMatchObject({ to: 244, outcome: 'green' })
  })
  it('charges a penalty for water and for leaving the course, and replays the spot', () => {
    const water = shot(250, 180, 4, 280)
    expect(water.outcome).toBe('water')
    expect(strokesOf([water])).toBe(2)
    expect(ballAt([water])).toBe(180)
    expect(shot(130, 170, 3, 220).outcome).toBe('out')
  })
  it('counts the clock as a stroke and stops three over par', () => {
    const late = Array.from({ length: 7 }, () => lateShot(0))
    expect(holeScore(late.slice(0, 6), 4)).toBeNull()
    expect(holeScore(late, 4)).toBe(7)
    expect(holeScore([shot(284, 0, 4, 262)], 4)).toBe(1)
  })
  it('names the clubs that help', () => {
    expect(advice(20)).toEqual({ kind: 'putt', tiers: [0] })
    expect(advice(284)).toEqual({ kind: 'in', tiers: [4] })
    expect(advice(190)).toEqual({ kind: 'green', tiers: [2, 3] })
    expect(advice(390).kind).toBe('far')
  })
  it('keeps every hole within its par length', () => {
    for (let day = 1; day <= 200; day++)
      PARS.forEach((par, hole) => {
        const length = lengthOf(`day ${day}`, hole)
        const [min, max] = { 3: [110, 170], 4: [220, 290], 5: [320, 400] }[par]!
        expect(length).toBeGreaterThanOrEqual(min)
        expect(length).toBeLessThanOrEqual(max)
      })
  })
})

describe('answer matching', () => {
  const index = indexOf([
    { name: 'צ׳יפס', tier: 0, also: [] },
    { name: 'דגניה', tier: 0, also: ['דגניה א'] },
    { name: 'חמוצים', tier: 1, also: ['מלפפון חמוץ'] },
    { name: 'תמנון', tier: 2, also: [] },
  ])
  it('accepts other spellings, kinds, and an English keyboard', () => {
    expect(find("צ'יפס", index)).toEqual({ kind: 'found', answer: 0 })
    expect(find('קיבוץ דגניה', index)).toEqual({ kind: 'found', answer: 1 })
    expect(find('ההחמוצים', index).kind).not.toBe('found')
    expect(find('חמוצים ', index)).toEqual({ kind: 'found', answer: 2 })
    expect(find(',nbui', index)).toEqual({ kind: 'found', answer: 3 })
  })
  it('forgives one wrong letter, asks about more, and refuses the rest', () => {
    expect(find('תמנוט', index)).toEqual({ kind: 'found', answer: 3 })
    expect(find('תמנוט', index, () => true)).toEqual({ kind: 'none' })
    expect(find('תמנון ענק', index)).toEqual({ kind: 'maybe', answer: 3 })
    expect(find('מכונית', index)).toEqual({ kind: 'none' })
  })
})

describe('reading an answer', () => {
  const about = (text: string) => QUESTIONS.find((q) => q.text.includes(text))!
  it('takes English words too', () => {
    expect(read(about('חיה שגרה במים'), 'dolphin').sure).toMatchObject({ name: 'Dolphin' })
  })
  it('offers to count an answer that is not listed, unless the list is complete', () => {
    expect(read(about('משהו שיש במטבח'), 'קוקוריקו')).toEqual({ maybe: undefined, own: { name: 'קוקוריקו', tier: 1 } })
    expect(read(about('משהו שיש במטבח'), 'אאאא').own).toBeUndefined()
    expect(read(about('שבט משבטי'), 'קוקוריקו')).toEqual({})
    expect(read(about('להתחלה'), 'שולחן').own).toBeUndefined()
    expect(read(about('להתחלה'), 'רדאדר').own).toBeDefined()
  })
})

describe('golf questions', () => {
  it('finds every answer under each of its names, once', () => {
    for (const question of QUESTIONS)
      question.answers.forEach((answer, n) => {
        for (const name of [answer.name, ...answer.also])
          expect(find(name, indexFor(question)), `${question.text}: ${name}`).toEqual({ kind: 'found', answer: n })
      })
  })
  it('has an answer for every club', () => {
    for (const question of QUESTIONS)
      expect(new Set(question.answers.map((a) => a.tier)).size, question.text).toBe(TIERS.length)
  })
  it('does not repeat a question within a round, or on the two days after', () => {
    for (let day = 1; day <= 4 * CYCLE; day++) {
      const texts = questionsFor(`day ${day}`, 'daily', day).flat().map((q) => q.text)
      expect(new Set(texts).size).toBe(35)
    }
    const own = (day: number) =>
      questionsFor(`day ${day}`, 'daily', day).flatMap((hole, h) => hole.slice(0, PARS[h]).map((q) => q.text))
    for (let day = 1; day <= 4 * CYCLE; day++)
      for (const later of [...own(day + 1), ...own(day + 2)]) expect(own(day)).not.toContain(later)
  })
  it('always gives an answer the same distance', () => {
    expect(yardsOf('q', 'a', 4)).toBe(yardsOf('q', 'a', 4))
  })
})
