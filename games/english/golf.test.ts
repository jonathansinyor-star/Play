import { describe, expect, it } from 'vitest'
import { readQuestions } from '../src/golf/questions'
import { find, indexOf } from './match'
import text from './questions.txt?raw'

const QUESTIONS = readQuestions(text)

describe('English answer matching', () => {
  const index = indexOf([
    { name: 'Degania', tier: 0, also: ['Degania Alef'] },
    { name: 'Olives', tier: 0, also: [] },
    { name: 'Safed', tier: 1, also: ['Tzfat'] },
    { name: 'Strawberry', tier: 2, also: [] },
  ])
  it('accepts plurals, articles, kinds and other spellings of Hebrew names', () => {
    expect(find('kibbutz degania', index)).toEqual({ kind: 'found', answer: 0 })
    expect(find('an olive', index)).toEqual({ kind: 'found', answer: 1 })
    expect(find('Tsfat', index)).toEqual({ kind: 'found', answer: 2 })
    expect(find('strawberries', index)).toEqual({ kind: 'found', answer: 3 })
  })
  it('asks about a bigger typo and refuses the rest', () => {
    expect(find('strawbery', index).kind).not.toBe('none')
    expect(find('strwaberry', index)).toEqual({ kind: 'maybe', answer: 3 })
    expect(find('elephant', index)).toEqual({ kind: 'none' })
  })
})

describe('English golf questions', () => {
  it('has as many as the Hebrew game, each with every rarity', () => {
    expect(QUESTIONS).toHaveLength(100)
    expect(new Set(QUESTIONS.map((q) => q.text)).size).toBe(100)
    for (const q of QUESTIONS) expect(new Set(q.answers.map((a) => a.tier)).size, q.text).toBe(5)
  })
  it('finds every answer and every other name of it', () => {
    const wrong: string[] = []
    for (const q of QUESTIONS) {
      const index = indexOf(q.answers)
      q.answers.forEach((answer, n) => {
        for (const name of [answer.name, ...answer.also]) {
          const match = find(name, index)
          if (!name || match.kind !== 'found' || match.answer !== n) wrong.push(`${q.text}: ${name}`)
        }
      })
    }
    expect(wrong).toEqual([])
  })
})
