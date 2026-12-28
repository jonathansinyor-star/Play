/** Answers typed in Hebrew count in the English game. The twin of src/golf/other.ts. */
import { find, indexOf } from '../src/golf/match'
import { otherFinder } from '../src/golf/otherFinder'
import text from '../src/golf/questions.txt?raw'

export const findOther = otherFinder(text, /[\u05d0-\u05ea]/, find, indexOf)
