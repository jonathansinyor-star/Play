/** localStorage that keeps working, for this visit only, when the browser blocks it. */
// The languages share an address, and their word golf has different questions.
const OWN = import.meta.env.MODE === 'english' ? 'en.' : ''
/** Kept once for both languages. */
const SHARED = ['cups', 'cup.results', 'room.name']
const keyOf = (name: string) => (SHARED.includes(name) ? name : OWN + name)
const memory = new Map<string, string>()

export function load<T>(name: string, fallback: T): T {
  const key = keyOf(name)
  let raw: string | null | undefined
  try {
    raw = localStorage.getItem(key)
  } catch {
    raw = memory.get(key)
  }
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function save(name: string, value: unknown): void {
  const key = keyOf(name)
  const raw = JSON.stringify(value)
  memory.set(key, raw)
  try {
    localStorage.setItem(key, raw)
  } catch {
    // Kept in memory above.
  }
}
