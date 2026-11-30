import { useEffect, useState } from 'react'
import { getLog, type LogEntry } from './hostApi'

export default function ActionLog({ version, onExpire }: { version: number; onExpire: (message: string) => void }) {
  const [entries, setEntries] = useState<LogEntry[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void getLog().then(result => {
      if (!active) return
      if (result.ok) {
        setEntries(result.data)
        setError('')
      } else if (result.expired) onExpire(result.message)
      else setError(result.message)
    })
    return () => { active = false }
  }, [version, onExpire])

  return (
    <section className="panel">
      <h2>Action log</h2>
      {error && <p role="alert">{error}</p>}
      {!entries && !error && <p role="status">Loading log…</p>}
      {entries?.length === 0 && <p>No actions yet.</p>}
      {!!entries?.length && (
        <div className="host-table">
          <table>
            <thead><tr><th scope="col">Time</th><th scope="col">Action</th><th scope="col">Team</th><th scope="col">Task</th></tr></thead>
            <tbody>
              {entries.map((entry, index) => (
                <tr key={index}>
                  <td><time dateTime={entry.at}>{new Date(entry.at).toLocaleString()}</time></td>
                  <td>{entry.action}</td>
                  <td>{entry.team_name ?? '—'}</td>
                  <td>{entry.task ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
