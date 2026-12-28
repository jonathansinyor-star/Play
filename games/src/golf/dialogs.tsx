import { DayList, Dialog } from '../core/dialogs'
import { loadShots, scoresOf, sum } from './progress'
import { TIERS } from './rules'

export function GolfHelp({ onClose, onPrivacy }: { onClose: () => void; onPrivacy: () => void }) {
  return (
    <Dialog title="איך משחקים" onClose={onClose}>
      <p>בכל חבטה מקבלים שאלה עם הרבה תשובות נכונות, וכותבים תשובה אחת. ככל שהתשובה נדירה יותר, הכדור עף רחוק יותר.</p>
      <table>
        <thead>
          <tr>
            <th scope="col">תשובה</th>
            <th scope="col">מקל</th>
            <th scope="col">יארדים</th>
          </tr>
        </thead>
        <tbody>
          {TIERS.map((tier) => (
            <tr key={tier.club}>
              <td>{tier.rarity}</td>
              <td>{tier.club}</td>
              <td>
                <bdi dir="ltr">
                  {tier.min}–{tier.max}
                </bdi>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        אם המרחק לגומה נמצא בטווח של המקל, הכדור נכנס ישר פנימה. במרחק של עד 25 יארד הכדור על הגרין, ושם רק תשובה
        נפוצה מכניסה אותו.
      </p>
      <p>יותר מ־45 יארד אחרי הגומה יש מים. נפילה למים היא עוד חבטה, וחוזרים לאותה נקודה.</p>
      <p>לכל חבטה יש 25 שניות. כשהזמן נגמר זו נחשבת חבטה, ומקבלים שאלה חדשה.</p>
      <p>
        כתבתם תשובה נכונה שלא ברשימה שלנו? לחצו שוב על ״חבטה״ והיא תיחשב תשובה לא נפוצה. רק בשאלות עם רשימה סגורה, כמו שבטי
        ישראל, זה לא אפשרי. אפשר לענות בעברית או באנגלית, ושגיאות כתיב קטנות לא מפריעות.
      </p>
      <p>חמש גומות, ופאר 20 בסך הכול. מי שמגיע לשלוש חבטות מעל הפאר עובר לגומה הבאה. פחות חבטות זה טוב יותר.</p>
      <p>את רמת הנדירות של התשובות קבענו בעצמנו. מסלול חדש עולה בכל חצות, לפי שעון ישראל.</p>
      <button className="text-link" onClick={onPrivacy}>
        פרטיות
      </button>
    </Dialog>
  )
}

export function GolfArchive(props: { today: number; onPick: (day: number) => void; onClose: () => void }) {
  return (
    <DayList
      {...props}
      unit="חבטות"
      empty="זה המסלול הראשון. מחר הוא יופיע כאן."
      stateOf={(day) => {
        const holes = loadShots(day)
        const scores = scoresOf(holes)
        return { played: Math.max(scores.length, Math.min(1, holes.length)), total: sum(scores) }
      }}
    />
  )
}
