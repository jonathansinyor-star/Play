import { readQuestions } from './questions'
import type { Answer, Index, Match } from './search'

/** The questions from here on are about words of one language. */
const ONE_LANGUAGE = 94

/** Looks answers up in the list of the other language, where every question has the same place. */
export function otherFinder(
  text: string,
  letters: RegExp,
  find: (text: string, index: Index) => Match,
  indexOf: (answers: Answer[]) => Index,
) {
  let questions: ReturnType<typeof readQuestions> | undefined
  return (question: number, typed: string): Answer | null => {
    if (question < 0 || question >= ONE_LANGUAGE || !letters.test(typed)) return null
    questions ??= readQuestions(text)
    const { answers } = questions[question]
    const match = find(typed, indexOf(answers))
    return match.kind === 'found' ? answers[match.answer] : null
  }
}
