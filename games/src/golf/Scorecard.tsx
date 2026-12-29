import type { Question } from './content'
import { TIERS, type Shot } from './rules'

/** Every question that was played, with all its answers by rarity. */
export function Scorecard({ questions, holes }: { questions: Question[][]; holes: Shot[][] }) {
  return (
    <section className="scorecard">
      <h2>כל השאלות והתשובות</h2>
      {holes.map((shots, hole) => (
        <div key={hole}>
          <h3>גומה {hole + 1}</h3>
          {shots.map((shot, i) => (
            <details key={i} className="card">
              <summary>
                <span>{questions[hole][i].text}</span>
                <b style={{ color: TIERS[shot.tier]?.color }}>{shot.answer || 'נגמר הזמן'}</b>
              </summary>
              <dl>
                {TIERS.map((tier, t) => (
                  <div key={t}>
                    <dt style={{ color: tier.color }}>{tier.rarity}</dt>
                    <dd>
                      {questions[hole][i].answers
                        .filter((a) => a.tier === t)
                        .map((a) => a.name)
                        .join(', ')}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
        </div>
      ))}
    </section>
  )
}
