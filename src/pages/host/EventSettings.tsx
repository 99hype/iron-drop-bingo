import { useState } from 'react'
import type { RunChange } from './HostPage'
import { setConfig, type EventConfig } from './hostApi'

const toUtcInput = (value: string) => new Date(value).toISOString().slice(0, -1)

export default function EventSettings({ config, runChange }: { config: EventConfig; runChange: RunChange }) {
  const [start, setStart] = useState(() => toUtcInput(config.start_at))
  const [end, setEnd] = useState(() => toUtcInput(config.end_at))
  const [task, setTask] = useState(config.center_task)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setPending(true)
    setError('')
    const result = await runChange(() => setConfig({
      start_at: `${start}Z`,
      end_at: `${end}Z`,
      center_task: task,
    }))
    setPending(false)
    if (!result.ok) setError(result.message)
  }

  return (
    <section className="panel">
      <h2>Event settings</h2>
      <form className="host-form" onSubmit={event => {
        event.preventDefault()
        void save()
      }}>
        <div className="host-actions">
          <label>Starts (UTC) <input type="datetime-local" required step="0.001" value={start} disabled={pending}
            onChange={event => setStart(event.target.value)} /></label>
          <label>Ends (UTC) <input type="datetime-local" required step="0.001" value={end} disabled={pending}
            onChange={event => setEnd(event.target.value)} /></label>
        </div>
        <label>Center task <textarea value={task} required disabled={pending} onChange={event => setTask(event.target.value)} /></label>
        <div><button disabled={pending}>{pending ? 'Saving…' : 'Save settings'}</button></div>
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  )
}
