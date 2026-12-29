import { find, indexOf, keysOf } from './match'
import { findOther } from './other'
import { hash, PAR, PARS, PICK_UP } from './rules'
import { readQuestions, type Question } from './questions'
import type { Index } from './search'
import text from './questions.txt?raw'

export type { Question }

export const QUESTIONS = readQuestions(text)

const indexes = new Map<string, Index>()
export function indexFor(question: Question) {
  let index = indexes.get(question.text)
  if (!index) indexes.set(question.text, (index = indexOf(question.answers)))
  return index
}

/** Every word in the answers of all questions. */
let words: Set<string> | undefined
function known(key: string) {
  words ??= new Set(QUESTIONS.flatMap((q) => q.answers.flatMap((a) => [a.name, ...a.also])).flatMap((name) => keysOf(name)[0] ?? []))
  return words.has(key)
}

/** The rarity of a good answer that nobody listed. */
export const OWN_TIER = 1

function canBeOwn(question: Question, typed: string): boolean {
  const letters = typed.toLowerCase().replace(/[^\p{L}]/gu, '')
  if (question.closed || letters.length < 2 || new Set(letters).size < 2) return false
  if (!question.form) return true
  if (question.form !== 'palindrome') return new RegExp(question.form).test(letters)
  const key = keysOf(typed)[0]?.[0] ?? ''
  return key.length > 2 && key === [...key].reverse().join('')
}

export type Reading = {
  /** The answer that was meant for sure, or the one that was probably meant. */
  sure?: { name: string; tier: number }
  maybe?: { name: string; tier: number }
  /** The player's own words, when they can count without being listed. */
  own?: { name: string; tier: number }
}

/** What a typed answer can count as. */
export function read(question: Question, typed: string): Reading {
  const match = find(typed, indexFor(question), known)
  if (match.kind === 'found') return { sure: question.answers[match.answer] }
  const other = findOther(QUESTIONS.indexOf(question), typed)
  if (other) return { sure: other }
  const name = typed.trim().replace(/\s+/g, ' ')
  return {
    maybe: match.kind === 'maybe' ? question.answers[match.answer] : undefined,
    own: canBeOwn(question, name) ? { name, tier: OWN_TIER } : undefined,
  }
}

const shuffled = (questions: Question[], seed: string) =>
  questions
    .map((question) => ({ question, order: hash(`${seed}/${question.text}`) }))
    .sort((a, b) => a.order - b.order)
    .map(({ question }) => question)

/** Turns that pass before a question comes back. */
export const CYCLE = Math.floor(QUESTIONS.length / PAR)

/** The questions of one turn. Every cycle has a new order, and starts with those the last turns did not use. */
function turnQuestions(deck: string, turn: number): Question[] {
  let order: Question[] = []
  for (let cycle = 0; cycle <= Math.floor((turn - 1) / CYCLE); cycle++) {
    const recent = new Set(order.slice(-2 * PAR))
    const next = shuffled(QUESTIONS, `${deck}/${cycle}`)
    order = [...next.filter((q) => !recent.has(q)), ...next.filter((q) => recent.has(q))].slice(0, CYCLE * PAR)
  }
  const start = ((turn - 1) % CYCLE) * PAR
  return order.slice(start, start + PAR)
}

/**
 * Questions for every hole, one for each stroke it can last. The strokes up to par use the questions of this turn:
 * a day in the daily game, or one game after another in a room. The strokes after par use others.
 */
export function questionsFor(round: string, deck: string, turn: number): Question[][] {
  const own = turnQuestions(deck, turn)
  const spare = shuffled(QUESTIONS.filter((q) => !own.includes(q)), round)
  let used = 0
  let extra = 0
  return PARS.map((par) =>
    Array.from({ length: par + PICK_UP }, (_, stroke) => (stroke < par ? own[used++] : spare[extra++])),
  )
}
