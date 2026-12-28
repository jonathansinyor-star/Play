import { useEffect, useRef, type ReactNode } from 'react'
import { cupsReady, roomsReady } from '../room/address'
import { dateOfDay } from './daily'
import { number } from './format'

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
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

/** Draft. Jonathan still has to check it and add a way to contact them. */
export function PrivacyDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="פרטיות" onClose={onClose}>
      <p>במשחקים היומיים, הניחושים, הסטטיסטיקה וההגדרות נשמרים רק בדפדפן שלכם. אין הרשמה, אין פרסומות ואין כלי מעקב.</p>
      {roomsReady && (
        <>
          <p>
            כשמשחקים עם חברים, השם שבחרתם, הניחושים וההודעות נשמרים בשרת של <bdi>Supabase</bdi> בגרמניה, ומי שנמצא
            בחדר רואה אותם. אין צורך בשם אמיתי.
          </p>
          {cupsReady && (
            <p>
              בתחרות היומית נשמרים השם שבחרתם והתוצאות של משחקי היום, וכל מי שיש לו את הקישור רואה אותם. יציאה מהתחרות
              מוחקת אותם, ותחרות שאיש לא פתח במשך 90 יום נמחקת כולה.
            </p>
          )}
          <p>חדר שלא היה בשימוש במשך יממה נמחק עם כל מה שבו, כשנפתח החדר הבא.</p>
        </>
      )}
      <p>כמו בכל אתר, השרתים שמגישים את המשחק מקבלים את כתובת ה־IP שלכם, ועשויים לשמור אותה זמן מוגבל לצורכי אבטחה.</p>
    </Dialog>
  )
}

export function DayList(props: {
  today: number
  empty: string
  /** What a total counts. */
  unit?: string
  stateOf: (day: number) => { played: number; total: number }
  onPick: (day: number) => void
  onClose: () => void
}) {
  const days = Array.from({ length: Math.min(60, props.today - 1) }, (_, i) => props.today - 1 - i)
  return (
    <Dialog title="ימים קודמים" onClose={props.onClose}>
      {days.length === 0 && <p>{props.empty}</p>}
      <ul className="archive">
        {days.map((day) => {
          const { played, total } = props.stateOf(day)
          return (
            <li key={day}>
              <button onClick={() => props.onPick(day)}>
                <span>{dateOfDay(day)}</span>
                <small>{played === 5 ? `${number.format(total)} ${props.unit ?? 'נקודות'}` : played ? 'באמצע' : 'עוד לא שיחקתם'}</small>
              </button>
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
