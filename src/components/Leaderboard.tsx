import { Link } from 'react-router-dom'
import type { Team, Tile } from '../lib/types'
import { score } from '../lib/board'

export default function Leaderboard({ teams, tiles }: { teams: Team[]; tiles: Tile[] }) {
  const rows = teams
    .map((t) => ({ t, pts: score(tiles, t.id) }))
    .sort((a, b) => b.pts - a.pts || a.t.sort - b.t.sort)
  return (
    <div className="panel leaderboard">
      {rows.map(({ t, pts }) => (
        <Link key={t.id} to={`/team/${t.id}`} className="lb-item" style={{ borderColor: t.color }}>
          <span className="swatch" style={{ background: t.color }} />
          {t.name} <b>{pts}</b>
        </Link>
      ))}
    </div>
  )
}
