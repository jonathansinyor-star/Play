const DAY_MS = 86_400_000
const FIRST_DAY = Date.UTC(2026, 11, 27)

const israelDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' })
const israelClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jerusalem',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/** Number of the daily, counted from 1. It changes at midnight in Israel. */
export function dayNumber(now = new Date()): number {
  const [y, m, d] = israelDate.format(now).split('-').map(Number)
  return Math.max(1, Math.round((Date.UTC(y, m - 1, d) - FIRST_DAY) / DAY_MS) + 1)
}

export function dateOfDay(day: number): string {
  return new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    FIRST_DAY + (day - 1) * DAY_MS,
  )
}

/** Seconds until midnight in Israel, read from the wall clock there. */
export function secondsToNextDay(now = new Date()): number {
  const [h, m, s] = israelClock.format(now).split(':').map(Number)
  return 86_400 - (h * 3600 + m * 60 + s)
}

export function formatCountdown(seconds: number): string {
  const part = (n: number) => String(Math.floor(n)).padStart(2, '0')
  return `${part(seconds / 3600)}:${part((seconds % 3600) / 60)}:${part(seconds % 60)}`
}
