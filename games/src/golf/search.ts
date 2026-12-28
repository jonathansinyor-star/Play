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

/** "typedKeys" may add keys that only count for what a player typed. */
export function searchWith(keysOf: Keys, typedKeys: Keys = keysOf) {
  /** For each level, which answer a key belongs to. A key that fits two answers belongs to none. */
  function indexOf(answers: Answer[]): Map<string, number>[] {
    const levels = Array.from({ length: 5 }, () => new Map<string, number>())
    answers.forEach((answer, n) => {
      for (const name of [answer.name, ...answer.also])
        keysOf(name).forEach((keys, level) => {
          for (const key of keys) {
            const owner = levels[level].get(key)
            levels[level].set(key, owner === undefined || owner === n ? n : -1)
          }
        })
    })
    return levels
  }

  function find(text: string, index: Map<string, number>[]): Match {
    const typed = typedKeys(text)
    for (let level = 0; level < typed.length; level++)
      for (const key of typed[level]) {
        const answer = index[level].get(key)
        if (answer !== undefined && answer >= 0) return { kind: 'found', answer }
      }

    let best = 3
    let answer = -1
    for (const key of typed[1] ?? []) {
      if (key.length < 3) continue
      const limit = key.length < 5 ? 1 : key.length < 9 ? 2 : 3
      for (const [other, owner] of index[1]) {
        if (owner < 0 || other.length < 3) continue
        const distance = editDistance(key, other)
        if (distance > limit || distance > best || distance >= other.length - 1) continue
        if (distance < best) [best, answer] = [distance, owner]
        else if (owner !== answer) answer = -1
      }
    }
    return answer >= 0 ? { kind: 'maybe', answer } : { kind: 'none' }
  }

  return { indexOf, find }
}
