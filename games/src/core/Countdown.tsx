import { useEffect, useState } from 'react'
import { formatCountdown, secondsToNextDay } from './daily'

/** Counts down to midnight in Israel, then opens the new daily. */
export function Countdown({ label }: { label: string }) {
  const [seconds, setSeconds] = useState(secondsToNextDay)
  useEffect(() => {
    const timer = setInterval(() => {
      const left = secondsToNextDay()
      setSeconds((before) => {
        // The count jumps back up at midnight: a new round is ready.
        if (left > before) location.reload()
        return left
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <p className="countdown">
      {label} <time dir="ltr">{formatCountdown(seconds)}</time>
    </p>
  )
}
