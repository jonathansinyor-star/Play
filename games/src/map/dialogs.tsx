import { DayList, Dialog } from '../core/dialogs'
import { contentFor } from './content'
import { loadGuesses, type Settings } from './progress'
import { scoreGuess } from './scoring'

export function HelpDialog({ onClose, onPrivacy }: { onClose: () => void; onPrivacy: () => void }) {
  return (
    <Dialog title="איך משחקים" onClose={onClose}>
      <p>בכל יום יש חמש נקודות מדויקות בישראל, כמו כיכר, תחנה, חוף או תל. בכל סיבוב מופיע שם, וצריך להקיש על המפה איפה שהוא נמצא. יש הקשה אחת לכל מקום.</p>
      <p>עד 60 נקודות על האזור הנכון, ועוד עד 40 על הנקודה עצמה. לכן שווה להתקרב עם המפה לפני שמקישים. מי שנמצא במחוז הנכון מקבל תוספת.</p>
      <table>
        <thead>
          <tr>
            <th scope="col">מרחק</th>
            <th scope="col">ניקוד</th>
          </tr>
        </thead>
        <tbody>
          {[
            ['1 ק״מ', 94],
            ['5 ק״מ', 72],
            ['15 ק״מ', 51],
            ['50 ק״מ', 29],
            ['100 ק״מ', 14],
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
      <button className="text-link" onClick={onPrivacy}>
        פרטיות
      </button>
    </Dialog>
  )
}

export function ArchiveDialog(props: { today: number; onPick: (day: number) => void; onClose: () => void }) {
  return (
    <DayList
      {...props}
      empty="זו המפה הראשונה. מחר היא תופיע כאן."
      stateOf={(day) => {
        const { places } = contentFor(day)
        const guesses = loadGuesses(day)
        return { played: guesses.length, total: guesses.reduce((sum, g, i) => sum + scoreGuess(g, places[i], i).points, 0) }
      }}
    />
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
