import { Link } from 'react-router-dom'
import type { useEventData } from '../state/useEventData'
import Board from '../components/Board'
import Leaderboard from '../components/Leaderboard'
import Feed from '../components/Feed'
import StartCountdown, { useNow } from '../components/StartCountdown'
import { score } from '../lib/board'

export default function Dashboard({ data }: { data: ReturnType<typeof useEventData> }) {
  const { teams, tiles, times } = data
  const now = useNow()
  const pre = times && now < Date.parse(times.start_at)
  const over = times && now > Date.parse(times.end_at)
  return (
    <main className="page">
      <h1>Iron Drop Bingo Bash</h1>
      {pre && <StartCountdown startAt={times.start_at} />}
      {over && <div className="panel banner">Event over — final standings</div>}
      {/* Task 9: mount the completion sequence overlay here (consumes data.queue / data.shift). */}
      {teams.length === 0 ? (
        <p className="panel muted">No teams yet.</p>
      ) : (
        <>
          <Leaderboard teams={teams} tiles={tiles} />
          <div className="dash">
            <div className="boards">
              {teams.map((t) => (
                <Link key={t.id} to={`/team/${t.id}`} className="panel mini-card">
                  <h2 style={{ color: t.color }}>{t.name} <span>{score(tiles, t.id)} pts</span></h2>
                  <Board tiles={tiles.filter((x) => x.team_id === t.id)} team={t} size="mini" />
                </Link>
              ))}
            </div>
            <Feed tiles={tiles} teams={teams} />
          </div>
        </>
      )}
    </main>
  )
}
