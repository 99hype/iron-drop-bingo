import { useState } from 'react'
import type { Player, Team } from '../../lib/types'
import type { RunChange } from './HostPage'
import { deleteTeam, saveRoster, saveTeam, type RosterEntry } from './hostApi'

type Props = {
  team: Team | undefined
  players: Player[]
  canChangeTeams: boolean
  teamCount: number
  runChange: RunChange
}

export default function TeamEditor({ team, players, canChangeTeams, teamCount, runChange }: Props) {
  return (
    <section className="panel">
      <h2>Teams and roster</h2>
      <TeamForm disabled={!canChangeTeams || teamCount >= 4} canDelete={false} runChange={runChange} />
      {team && (
        <>
          <TeamForm key={team.id} team={team} disabled={false} canDelete={canChangeTeams} runChange={runChange} />
          <RosterForm key={team.id} team={team} players={players.filter(player => player.team_id === team.id)}
            runChange={runChange} />
        </>
      )}
    </section>
  )
}

function TeamForm({ team, disabled, canDelete, runChange }: {
  team?: Team
  disabled: boolean
  canDelete: boolean
  runChange: RunChange
}) {
  const [name, setName] = useState(team?.name ?? '')
  const [color, setColor] = useState(team?.color ?? '#f2c94c')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setPending(true)
    setError('')
    const result = await runChange(() => saveTeam(team?.id ?? null, name, color))
    setPending(false)
    if (!result.ok) setError(result.message)
    else if (!team) setName('')
  }

  async function remove() {
    if (!team || !window.confirm(`Delete ${team.name} and its roster?`)) return
    setPending(true)
    setError('')
    const result = await runChange(() => deleteTeam(team.id))
    setPending(false)
    if (!result.ok) setError(result.message)
  }

  return (
    <form className="host-form" onSubmit={event => {
      event.preventDefault()
      void save()
    }}>
      <fieldset disabled={disabled || pending}>
        <legend>{team ? `Edit ${team.name}` : 'New team'}</legend>
        <div className="host-actions">
          <label>Name <input value={name} required maxLength={32} onChange={event => setName(event.target.value)} /></label>
          <label>Color <input type="color" value={color} onChange={event => setColor(event.target.value)} /></label>
          <button>{team ? 'Save team' : 'Create team'}</button>
          {team && <button type="button" disabled={!canDelete} onClick={() => void remove()}>Delete team</button>}
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

type RosterRow = RosterEntry & { id: string }

function RosterForm({ team, players, runChange }: { team: Team; players: Player[]; runChange: RunChange }) {
  const [rows, setRows] = useState<RosterRow[]>(players)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  function updateRow(id: string, change: Partial<RosterEntry>) {
    setRows(current => current.map(row => row.id === id ? { ...row, ...change } : row))
  }

  async function save() {
    setPending(true)
    setError('')
    const result = await runChange(() => saveRoster(team.id, rows.map(({ rsn, is_captain }) => ({ rsn, is_captain }))))
    setPending(false)
    if (!result.ok) setError(result.message)
  }

  return (
    <form className="host-form" onSubmit={event => {
      event.preventDefault()
      void save()
    }}>
      <fieldset disabled={pending}>
        <legend>{team.name} roster</legend>
        {rows.map(row => (
          <div className="host-actions host-roster-row" key={row.id}>
            <label>RSN <input value={row.rsn} required maxLength={12}
              onChange={event => updateRow(row.id, { rsn: event.target.value })} /></label>
            <label className="host-checkbox">
              <input type="checkbox" checked={row.is_captain}
                onChange={event => updateRow(row.id, { is_captain: event.target.checked })} /> Captain
            </label>
            <button type="button" onClick={() => setRows(current => current.filter(item => item.id !== row.id))}>Remove player</button>
          </div>
        ))}
        <div className="host-actions">
          <button type="button" onClick={() => setRows(current => [
            ...current, { id: crypto.randomUUID(), rsn: '', is_captain: false },
          ])}>Add player</button>
          <button>Save roster</button>
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
