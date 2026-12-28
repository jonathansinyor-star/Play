import { DayList, Dialog } from '../core/dialogs'
import { number } from '../core/format'
import { photosFor } from './content'
import { loadGuesses } from './progress'
import { placePoints, scorePhoto, yearPoints } from './scoring'

export function PhotoHelp({ onClose, onPrivacy }: { onClose: () => void; onPrivacy: () => void }) {
  return (
    <Dialog title="איך משחקים" onClose={onClose}>
      <p>בכל יום יש חמישה צילומים מישראל, מ־1900 ועד היום. בכל צילום מסמנים על המפה איפה הוא צולם, ובוחרים באיזו שנה.</p>
      <p>כל צילום שווה עד 10,000 נקודות: 5,000 על השנה ו־5,000 על המקום. אין הגבלת זמן.</p>
      <table>
        <thead>
          <tr>
            <th scope="col">הפרש בשנים</th>
            <th scope="col">ניקוד</th>
            <th scope="col">מרחק</th>
            <th scope="col">ניקוד</th>
          </tr>
        </thead>
        <tbody>
          {[
            [1, 1],
            [5, 10],
            [10, 25],
            [20, 50],
            [50, 100],
          ].map(([years, km]) => (
            <tr key={years}>
              <td>{years}</td>
              <td>{number.format(yearPoints(years))}</td>
              <td>{km} ק״מ</td>
              <td>{number.format(placePoints(km))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>אפשר להגדיל את הצילום ולחפש רמזים: שלטים, מכוניות, בגדים וקו הרקיע.</p>
      <p>צילומים חדשים עולים בכל חצות, לפי שעון ישראל.</p>
      <p className="sources">
        המפה: <bdi>© OpenStreetMap contributors, Overture Maps Foundation</bdi>. הצלם והרישיון של כל צילום מופיעים אחרי
        הניחוש.
      </p>
      <button className="text-link" onClick={onPrivacy}>
        פרטיות
      </button>
    </Dialog>
  )
}

export function PhotoArchive(props: { today: number; onPick: (day: number) => void; onClose: () => void }) {
  return (
    <DayList
      {...props}
      empty="אלה הצילומים הראשונים. מחר הם יופיעו כאן."
      stateOf={(day) => {
        const guesses = loadGuesses(day)
        const photos = photosFor(day)
        return { played: guesses.length, total: guesses.reduce((sum, g, i) => sum + scorePhoto(g, photos[i]).points, 0) }
      }}
    />
  )
}
