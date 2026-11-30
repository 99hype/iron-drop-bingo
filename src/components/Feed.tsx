import type { Team, Tile } from '../lib/types'
import { feed } from '../lib/board'
import { useNow } from './StartCountdown'

function ago(iso: string, now: number) {
  const m = Math.max(0, Math.floor((now - Date.parse(iso)) / 60000))
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  if (m < 1440) return `${Math.floor(m / 60)}h ago`
  return `${Math.floor(m / 1440)}d ago`
}

export default function Feed({ tiles, teams }: { tiles: Tile[]; teams: Team[] }) {
  const now = useNow(30_000)
  const items = feed(tiles, teams)
  return (
    <div className="panel feed">
      <h2>Recent drops</h2>
      {items.length === 0 && <p className="muted">Nothing yet.</p>}
      <ul>
        {items.map(({ team, tile }) => (
          <li key={tile.id} style={{ borderColor: team.color }}>
            <b style={{ color: team.color }}>{team.name}</b> completed {tile.task || tile.label}
            <span className="muted"> · {ago(tile.completed_at!, now)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
