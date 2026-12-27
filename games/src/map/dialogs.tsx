import { useEffect, useRef, type ReactNode } from 'react'
import { dateOfDay } from '../core/daily'
import { contentFor } from './content'
import { loadGuesses, type Settings } from './progress'
import { scoreGuess } from './scoring'

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
    >
      <div className="dialog-body">
        <header>
          <h2 id="dialog-title">{title}</h2>
          <button className="close" onClick={() => ref.current?.close()}>
            סגירה
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="איך משחקים" onClose={onClose}>
      <p>בכל יום יש חמישה מקומות בישראל. בכל סיבוב מופיע שם, וצריך להקיש על המפה איפה שהוא נמצא. יש הקשה אחת לכל מקום.</p>
      <p>ככל שההקשה קרובה יותר, הניקוד גבוה יותר, עד 100. מי שנמצא במחוז הנכון מקבל תוספת.</p>
      <table>
        <thead>
          <tr>
            <th scope="col">מרחק</th>
            <th scope="col">ניקוד</th>
          </tr>
        </thead>
        <tbody>
          {[
            ['10 ק״מ', 90],
            ['50 ק״מ', 60],
            ['100 ק״מ', 36],
            ['200 ק״מ', 13],
          ].map(([km, score]) => (
            <tr key={km}>
              <td>{km}</td>
              <td>{score}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>הסיבוב השלישי נספר פי 2, והרביעי והחמישי פי 3. הניקוד המרבי הוא 1,000.</p>
      <p>מפה חדשה עולה בכל חצות, לפי שעון ישראל.</p>
      <p className="sources">
        <bdi>Contains modified Copernicus Sentinel data 2026.</bdi> תמונת כדור הארץ: <bdi>NASA Blue Marble</bdi>. גבהים:{' '}
        <bdi>Terrain Tiles (AWS Open Data)</bdi>. מחוזות: <bdi>© OpenStreetMap contributors, Overture Maps Foundation</bdi>,
        וגם <bdi>Natural Earth</bdi>.
      </p>
      <p className="sources">הניחושים, הסטטיסטיקה וההגדרות נשמרים רק בדפדפן שלכם.</p>
    </Dialog>
  )
}

export function ArchiveDialog(props: { today: number; onPick: (day: number) => void; onClose: () => void }) {
  const days = Array.from({ length: Math.min(60, props.today - 1) }, (_, i) => props.today - 1 - i)
  return (
    <Dialog title="ימים קודמים" onClose={props.onClose}>
      {days.length === 0 && <p>זו המפה הראשונה. מחר היא תופיע כאן.</p>}
      <ul className="archive">
        {days.map((day) => {
          const { places } = contentFor(day)
          const guesses = loadGuesses(day)
          const total = guesses.reduce((sum, g, i) => sum + scoreGuess(g, places[i], i).points, 0)
          return (
            <li key={day}>
              <button onClick={() => props.onPick(day)}>
                <span>{dateOfDay(day)}</span>
                <small>{guesses.length === 5 ? `${total} נקודות` : guesses.length ? 'באמצע' : 'עוד לא שיחקתם'}</small>
              </button>
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}

export function SettingsDialog(props: { settings: Settings; onChange: (s: Settings) => void; onClose: () => void }) {
  return (
    <Dialog title="הגדרות" onClose={props.onClose}>
      <label className="switch">
        <span>
          לאשר כל ניחוש
          <small>ההקשה מניחה סיכה, ורק כפתור נועל אותה. שימושי בטלפון.</small>
        </span>
        <input
          type="checkbox"
          checked={props.settings.confirm}
          onChange={(e) => props.onChange({ ...props.settings, confirm: e.target.checked })}
        />
      </label>
    </Dialog>
  )
}
