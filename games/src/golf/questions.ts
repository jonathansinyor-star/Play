import type { Answer } from './search'

export interface Question {
  text: string
  answers: Answer[]
  /** Every right answer is listed, so nothing else can count. */
  closed: boolean
  /** What an answer that is not listed must look like: a pattern, or "palindrome". */
  form?: string
}

/** Reads questions.txt. The top of that file explains how it is written. */
export function readQuestions(source: string): Question[] {
  const list: Question[] = []
  for (const line of source.split('\n').map((l) => l.trim())) {
    if (!line || line.startsWith('//')) continue
    if (/^[?!] /.test(line)) list.push({ text: line.slice(2), answers: [], closed: line[0] === '!' })
    else if (line.startsWith('~ ')) list.at(-1)!.form = line.slice(2)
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
