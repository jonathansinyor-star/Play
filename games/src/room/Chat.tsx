import { useEffect, useRef, useState, type FormEvent } from 'react'
import { COLORS } from './RoomGame'
import type { RoomMessage } from './api'

const QUICK = ['יאללה', 'כל הכבוד', 'איך ידעתם?', 'זה היה קרוב', 'עוד משחק?']

export function Chat(props: { messages: RoomMessage[]; mySeat: number; onSay: (body: string) => void }) {
  const [text, setText] = useState('')
  const log = useRef<HTMLOListElement>(null)
  const last = props.messages.at(-1)?.id
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [last])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    props.onSay(text)
    setText('')
  }
  return (
    <section className="chat" aria-label="צ׳אט החדר">
      <ol ref={log} aria-live="polite">
        {props.messages.map((m) => (
          <li key={m.id}>
            <b style={{ color: COLORS[m.seat - 1] }}>{m.name}</b> <bdi>{m.body}</bdi>
          </li>
        ))}
        {props.messages.length === 0 && <li className="empty">רק מי שבחדר רואה את ההודעות.</li>}
      </ol>
      <div className="quick">
        {QUICK.map((body) => (
          <button key={body} type="button" onClick={() => props.onSay(body)}>
            {body}
          </button>
        ))}
      </div>
      <form onSubmit={submit}>
        <input
          aria-label="הודעה"
          name="message"
          value={text}
          maxLength={200}
          autoComplete="off"
          enterKeyHint="send"
          placeholder="הודעה לחדר…"
          onChange={(e) => setText(e.target.value)}
        />
        <button className="send">שליחה</button>
      </form>
    </section>
  )
}
