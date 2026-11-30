import { useCallback, useEffect, useState } from 'react'
import type { useEventData } from '../../state/useEventData'
import { useNow } from '../../components/StartCountdown'
import ActionLog from './ActionLog'
import EventSettings from './EventSettings'
import HostBoard from './HostBoard'
import HostLogin from './HostLogin'
import TeamEditor from './TeamEditor'
import { getConfig, getSession, login, logout, type EventConfig, type Result } from './hostApi'

type Status = { phase: 'checking' } | { phase: 'login'; message: string } | { phase: 'ready'; config: EventConfig }

export default function HostPage({ data }: { data: ReturnType<typeof useEventData> }) {
  const [status, setStatus] = useState<Status>({ phase: 'checking' })
  const [loggingIn, setLoggingIn] = useState(false)

  useEffect(() => {
    let active = true
    void (async () => {
      const session = await getSession()
      if (!active) return
      if (!session.ok || !session.data) {
        setStatus({ phase: 'login', message: session.ok ? '' : session.message })
        return
      }
      const result = await getConfig()
      if (active) setStatus(result.ok
        ? { phase: 'ready', config: result.data }
        : { phase: 'login', message: result.message })
    })()
    return () => { active = false }
  }, [])

  const requireLogin = useCallback((message: string) => setStatus({ phase: 'login', message }), [])

  async function signIn(password: string) {
    setLoggingIn(true)
    const signedIn = await login(password)
    const result = signedIn.ok ? await getConfig() : signedIn
    setLoggingIn(false)
    if (result.ok) setStatus({ phase: 'ready', config: result.data })
    else requireLogin(result.message)
  }

  return (
    <main className="page host">
      <h1>Host panel</h1>
      {status.phase === 'checking' && <p role="status">Checking session…</p>}
      {status.phase === 'login' && <HostLogin error={status.message} pending={loggingIn} onLogin={signIn} />}
      {status.phase === 'ready' && <HostTools data={data} config={status.config} requireLogin={requireLogin} />}
    </main>
  )
}

export type RunChange = (
  request: () => Promise<Result | { ok: true; data: string }>,
) => Promise<Result>

function HostTools({ data, config, requireLogin }: {
  data: ReturnType<typeof useEventData>
  config: EventConfig
  requireLogin: (message: string) => void
}) {
  const { teams, players, tiles, times, refresh } = data
  const [teamId, setTeamId] = useState('')
  const [logVersion, setLogVersion] = useState(0)
  const [signingOut, setSigningOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const now = useNow()
  const team = teams.find(item => item.id === teamId) ?? teams[0]
  const canChangeTeams = Boolean(times && now < Date.parse(times.start_at))

  const runChange: RunChange = async request => {
    const result = await request()
    if (!result.ok) {
      if (result.expired) requireLogin(result.message)
      return result
    }
    await refresh()
    setLogVersion(version => version + 1)
    return { ok: true }
  }

  async function signOut() {
    setSigningOut(true)
    setLogoutError('')
    const result = await logout()
    if (result.ok || result.expired) requireLogin(result.ok ? '' : result.message)
    else {
      setLogoutError(result.message)
      setSigningOut(false)
    }
  }

  return (
    <>
      <div className="host-actions">
        <button type="button" disabled={signingOut} onClick={() => void signOut()}>Log out</button>
        {logoutError && <p role="alert">{logoutError}</p>}
      </div>
      <section className="panel host-form">
        <label>
          Active team
          <select value={team?.id ?? ''} disabled={!team} onChange={event => setTeamId(event.target.value)}>
            {!team && <option value="">No teams</option>}
            {teams.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      </section>
      {team && <HostBoard key={team.id} team={team} tiles={tiles.filter(tile => tile.team_id === team.id)}
        runChange={runChange} />}
      <TeamEditor team={team} players={players} canChangeTeams={canChangeTeams} teamCount={teams.length}
        runChange={runChange} />
      <EventSettings config={config} runChange={runChange} />
      <ActionLog version={logVersion} onExpire={requireLogin} />
    </>
  )
}
