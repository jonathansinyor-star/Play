/** Answers typed in English count in the Hebrew game. In the English game english/other.ts does the opposite. */
import { find, indexOf } from '../../english/match'
import text from '../../english/questions.txt?raw'
import { otherFinder } from './otherFinder'

export const findOther = otherFinder(text, /[a-z]/i, find, indexOf)
