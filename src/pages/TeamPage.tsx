import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { useEventData } from '../state/useEventData'
import type { Tile } from '../lib/types'
import { SequenceHost } from '../components/Sequence'
import Board from '../components/Board'
import Roster from '../components/Roster'
import StartCountdown, { useNow } from '../components/StartCountdown'
import { score } from '../lib/board'

const safeUrl = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null)

export default function TeamPage({ data }: { data: ReturnType<typeof useEventData> }) {
  const { id } = useParams()
  const { teams, players, tiles, times } = data
  const [selId, setSelId] = useState<string | null>(null)
  const now = useNow()
  const team = teams.find((t) => t.id === id)
  if (!team) {
    return (
      <main className="page">
        <Link to="/">← All teams</Link>
        <p className="panel muted">{teams.length ? 'Team not found.' : 'Loading…'}</p>
      </main>
    )
  }
  const mine = tiles.filter((t) => t.team_id === team.id)
  const sel: Tile | undefined = mine.find((t) => t.id === selId)
  const proof = safeUrl(sel?.proof_url ?? null)
  const pre = times && now < Date.parse(times.start_at)
  const over = times && now > Date.parse(times.end_at)
  return (
    <main className="page">
      <Link to="/">← All teams</Link>
      <h1 style={{ color: team.color }}>{team.name} <span>{score(tiles, team.id)} pts</span></h1>
      {pre && <StartCountdown startAt={times.start_at} />}
      {over && <div className="panel banner">Event over — final standings</div>}
      <SequenceHost data={data} teamId={team.id} />
      <div className="team-layout">
        <div>
          <Board tiles={mine} team={team} size="full" onTileClick={(t) => setSelId(t.id)} />
          {sel && (
            <div className="panel detail">
              <h2>{sel.label}</h2>
              <p>{sel.task}</p>
              <p>{sel.points} pts</p>
              <p className="muted">
                {sel.completed_at ? `Completed ${new Date(sel.completed_at).toLocaleString()}` : 'Not completed'}
              </p>
              {proof && <a href={proof} target="_blank" rel="noopener noreferrer">View proof</a>}
            </div>
          )}
        </div>
        <Roster players={players.filter((p) => p.team_id === team.id)} />
      </div>
    </main>
  )
}
