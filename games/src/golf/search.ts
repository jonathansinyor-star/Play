/** Looks an answer up. The keys of a text belong to its language: see match.ts, and english/match.ts. */

export interface Answer {
  name: string
  tier: number
  /** Other names for the same thing. */
  also: string[]
}

export type Match = { kind: 'found' | 'maybe'; answer: number } | { kind: 'none' }

export function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 9
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

type Keys = (text: string) => string[][]
export type Index = Map<string, number>[]

const PARTS = 5

/** "typedKeys" may add keys that only count for what a player typed. */
export function searchWith(keysOf: Keys, typedKeys: Keys = keysOf) {
  /** The words of a name, without endings. */
  const partsOf = (text: string) =>
    text
      .split(/[\s,/\-\u05be]+/)
      .filter((part) => part.replace(/[^\p{L}]/gu, '').length > 2)
      .map((part) => keysOf(part)[2]?.[0] ?? '')

  /**
   * For each level, which answer a key belongs to. A key that fits two answers belongs to the more common one.
   * The last level has the single words of longer names.
   */
  function indexOf(answers: Answer[]): Index {
    const levels = Array.from({ length: PARTS + 1 }, () => new Map<string, number>())
    answers.forEach((answer, n) => {
      const add = (level: number, key: string) => {
        const owner = levels[level].get(key)
        if (owner === undefined || answer.tier < answers[owner].tier) levels[level].set(key, n)
      }
      for (const name of [answer.name, ...answer.also]) {
        keysOf(name).forEach((keys, level) => keys.forEach((key) => add(level, key)))
        const parts = partsOf(name)
        if (parts.length > 1) for (const key of parts) if (key.length > 3) add(PARTS, key)
      }
    })
    return levels
  }

  /** The answer this text names, or -1. */
  function lookUp(text: string, index: Index): number {
    const typed = typedKeys(text)
    for (let level = 0; level < typed.length; level++)
      for (const key of typed[level]) {
        const answer = index[level].get(key)
        if (answer !== undefined) return answer
      }
    return -1
  }

  /** "known" tells real words from typos, so that one word is never taken for another. */
  function find(text: string, index: Index, known: (key: string) => boolean = () => false): Match {
    const exact = lookUp(text, index)
    if (exact >= 0) return { kind: 'found', answer: exact }

    // "Black olives" for olives, and "Weizmann" for Chaim Weizmann.
    const parts = partsOf(text)
    const part = parts.length > 1 ? parts.map((key) => index[2].get(key)).find((n) => n !== undefined) : index[PARTS].get(parts[0])
    if (part !== undefined) return { kind: 'maybe', answer: part }

    let best = 4
    let answer = -1
    for (const key of typedKeys(text)[1] ?? []) {
      if (key.length < 3 || known(key)) continue
      const limit = key.length < 7 ? 1 : key.length < 10 ? 2 : 3
      for (const [other, owner] of index[1]) {
        if (other.length < 3) continue
        const distance = editDistance(key, other)
        if (distance > limit || distance > best || distance >= other.length - 1) continue
        if (distance < best) [best, answer] = [distance, owner]
        else if (owner !== answer) answer = -1
      }
      if (answer >= 0) return { kind: best === 1 && key.length > 4 ? 'found' : 'maybe', answer }
    }
    return { kind: 'none' }
  }

  return { indexOf, find }
}
