import './photo.css'
import { useMemo, type ReactNode } from 'react'
import { kmText, number } from '../core/format'
import type { LatLon } from '../map/geo'
import { photoUrl } from './content'
import type { PhotoGuess, PhotoScore } from './scoring'
import { StreetMap } from './StreetMap'

export interface Answer extends LatLon {
  id: string
  year: number
  ratio: number
  place: string
  caption: string
  credit: string
  license: string
  licenseUrl: string
  source: string
}

export interface Entry {
  key: string | number
  guess: PhotoGuess
  color: string
  label?: string
}

export const yearsText = (years: number) =>
  years === 0 ? 'בדיוק השנה' : years === 1 ? 'שנה אחת הפרש' : years === 2 ? 'שנתיים הפרש' : `${years} שנים הפרש`

/** The answer on one side and the photo with the scores on the other. */
export function PhotoResult({ answer, entries, children }: { answer: Answer; entries: Entry[]; children: ReactNode }) {
  const marks = useMemo(() => ({ pairs: entries.map(({ guess, color, label }) => ({ guess: { ...guess, color, label }, answer })) }), [entries, answer])
  const frame = useMemo(() => [answer, ...entries.map((e) => e.guess)], [answer, entries])
  return (
    <main className="photo-result">
      <section className="answer">
        <h2>
          {answer.place}, <bdi>{answer.year}</bdi>
        </h2>
        <p className="caption">{answer.caption}</p>
        <p className="photo-credit">
          צילום: <bdi>{answer.credit}</bdi>,{' '}
          <a href={answer.licenseUrl} target="_blank" rel="noreferrer">
            <bdi>{answer.license}</bdi>
          </a>
          ,{' '}
          <a href={answer.source} target="_blank" rel="noreferrer">
            המקור
          </a>
        </p>
        <StreetMap
          marks={marks}
          frame={frame}
          padding={{ top: 70, right: 50, bottom: 40, left: 50 }}
          view={answer.id}
          label="מפה עם הניחוש והמקום הנכון"
        />
      </section>
      <section className="scored">
        <img src={photoUrl(answer.id)} alt={answer.caption} style={{ aspectRatio: answer.ratio }} />
        {children}
      </section>
    </main>
  )
}

export function ScoreParts({ guess, score, year }: { guess: PhotoGuess; score: PhotoScore; year: number }) {
  return (
    <dl className="parts">
      <div>
        <dt>שנה</dt>
        <dd>{number.format(score.yearPoints)}</dd>
        <dd className="detail">
          {yearsText(score.yearsOff)}
          {guess.year !== year && (
            <>
              . ניחשתם <bdi>{guess.year}</bdi>
            </>
          )}
        </dd>
      </div>
      <div>
        <dt>מקום</dt>
        <dd>{number.format(score.placePoints)}</dd>
        <dd className="detail">במרחק {kmText(score.km)}</dd>
      </div>
      <div className="sum">
        <dt>ביחד</dt>
        <dd>{number.format(score.points)}</dd>
        <dd className="detail">מתוך 10,000</dd>
      </div>
    </dl>
  )
}
