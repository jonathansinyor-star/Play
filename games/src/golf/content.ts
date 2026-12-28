import { indexOf, type Answer } from './match'
import { hash, PAR, PARS, PICK_UP } from './rules'
import text from './questions.txt?raw'

export interface Question {
  text: string
  answers: Answer[]
}

/** Reads questions.txt. The top of that file explains how it is written. */
export function readQuestions(source: string): Question[] {
  const list: Question[] = []
  for (const line of source.split('\n').map((l) => l.trim())) {
    if (!line || line.startsWith('//')) continue
    if (line.startsWith('? ')) list.push({ text: line.slice(2), answers: [] })
    else {
      const tier = Number(line[0]) - 1
      for (const entry of line.slice(2).split(',')) {
        const [name, ...also] = entry.split('=').map((part) => part.trim())
        list.at(-1)!.answers.push({ name, tier, also })
      }
    }
  }
  return list
}

export const QUESTIONS = readQuestions(text)

const indexes = new Map<string, Map<string, number>[]>()
export function indexFor(question: Question) {
  let index = indexes.get(question.text)
  if (!index) indexes.set(question.text, (index = indexOf(question.answers)))
  return index
}

const shuffled = (questions: Question[], seed: string) =>
  questions
    .map((question) => ({ question, order: hash(`${seed}/${question.text}`) }))
    .sort((a, b) => a.order - b.order)
    .map(({ question }) => question)

/** Days that pass before a daily question can come back. */
export const CYCLE = Math.floor(QUESTIONS.length / PAR)

/** The questions of one daily. Every cycle has a new order, and starts with those the last days did not use. */
function dailyQuestions(day: number): Question[] {
  let order: Question[] = []
  for (let cycle = 0; cycle <= Math.floor((day - 1) / CYCLE); cycle++) {
    const recent = new Set(order.slice(-2 * PAR))
    const next = shuffled(QUESTIONS, `cycle ${cycle}`)
    order = [...next.filter((q) => !recent.has(q)), ...next.filter((q) => recent.has(q))].slice(0, CYCLE * PAR)
  }
  const start = ((day - 1) % CYCLE) * PAR
  return order.slice(start, start + PAR)
}

/**
 * Questions for every hole, one for each stroke it can last. In a daily the strokes up to par use the questions
 * of the day, and the strokes after par use others.
 */
export function questionsFor(round: string, day: number | null): Question[][] {
  const own = day === null ? shuffled(QUESTIONS, round).slice(0, PAR) : dailyQuestions(day)
  const spare = shuffled(QUESTIONS.filter((q) => !own.includes(q)), round)
  let used = 0
  let extra = 0
  return PARS.map((par) =>
    Array.from({ length: par + PICK_UP }, (_, stroke) => (stroke < par ? own[used++] : spare[extra++])),
  )
}
