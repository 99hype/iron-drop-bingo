import type { Player } from '../lib/types'

export default function Roster({ players }: { players: Player[] }) {
  return (
    <div className="panel roster">
      <h2>Roster</h2>
      {players.length === 0 && <p className="muted">No players yet.</p>}
      <ul>
        {players.map((p) => (
          <li key={p.id}>{p.is_captain && '⭐ '}{p.rsn}</li>
        ))}
      </ul>
    </div>
  )
}
