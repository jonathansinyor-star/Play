import { FIRST_YEAR, LAST_YEAR } from './scoring'

/** Where the slider rests before a year is chosen. */
export const START_YEAR = 1962

export function YearSlider(props: { year: number | null; onYear: (year: number) => void; disabled?: boolean }) {
  const { year, onYear, disabled } = props
  const shown = year ?? START_YEAR
  const step = (by: number) => onYear(Math.min(LAST_YEAR, Math.max(FIRST_YEAR, shown + by)))
  return (
    <div className="year" dir="ltr">
      <output className={year === null ? 'unset' : ''} htmlFor="year">
        {shown}
      </output>
      <div className="year-row">
        <button onClick={() => step(-1)} disabled={disabled || shown === FIRST_YEAR} aria-label="שנה אחת אחורה">
          <Arrow back />
        </button>
        <input
          id="year"
          type="range"
          min={FIRST_YEAR}
          max={LAST_YEAR}
          value={shown}
          disabled={disabled}
          aria-label="שנת הצילום"
          style={{ '--at': `${((shown - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR)) * 100}%` } as React.CSSProperties}
          onChange={(e) => onYear(Number(e.target.value))}
          // A press on the starting year does not change the value, but it is still a choice.
          onPointerUp={(e) => onYear(Number(e.currentTarget.value))}
        />
        <button onClick={() => step(1)} disabled={disabled || shown === LAST_YEAR} aria-label="שנה אחת קדימה">
          <Arrow />
        </button>
      </div>
      <div className="year-ends" aria-hidden="true">
        <span>{FIRST_YEAR}</span>
        <span>{LAST_YEAR}</span>
      </div>
    </div>
  )
}

const Arrow = ({ back }: { back?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d={back ? 'M11 3 5 9l6 6' : 'm7 3 6 6-6 6'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
)
