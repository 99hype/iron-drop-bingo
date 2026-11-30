import { supabase } from '../../lib/supabase'
import type { EventTimes, Player } from '../../lib/types'

type Failure = { ok: false; message: string; expired: boolean }
type Success<T> = [T] extends [void] ? { ok: true } : { ok: true; data: T }
export type Result<T = void> = Success<T> | Failure

export type RosterEntry = Pick<Player, 'rsn' | 'is_captain'>
export type EventConfig = EventTimes & { center_task: string }
export type LogEntry = { at: string; action: string; team_name: string | null; task: string | null }

type RequestError = { message: string; status?: number; code?: string }

function failure(error: RequestError, status?: number, authenticated = true): Failure {
  const expired = authenticated && (
    status === 401 || error.status === 401 || error.code === 'PGRST301' || /\bJWT\b/i.test(error.message)
  )
  return { ok: false, expired, message: expired ? 'Session expired — log in again' : error.message }
}

async function readRpc<T>(name: string, args?: Record<string, unknown>): Promise<{ ok: true; data: T } | Failure> {
  const { data, error, status } = await supabase.rpc(name, args)
  return error ? failure(error, status) : { ok: true, data: data as T }
}

async function writeRpc(name: string, args: Record<string, unknown>): Promise<Result> {
  const result = await readRpc<null>(name, args)
  return result.ok ? { ok: true } : result
}

export async function getSession(): Promise<Result<boolean>> {
  const { data, error } = await supabase.auth.getSession()
  return error ? failure(error) : { ok: true, data: Boolean(data.session) }
}

export async function login(password: string): Promise<Result> {
  const email = import.meta.env.VITE_HOST_EMAIL
  if (!email) return { ok: false, expired: false, message: 'Host email is not configured' }
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  return error ? failure(error, undefined, false) : { ok: true }
}

export async function logout(): Promise<Result> {
  const { error } = await supabase.auth.signOut({ scope: 'local' })
  return error ? failure(error) : { ok: true }
}

export const completeTile = (tile: string, proof: string | null = null) =>
  writeRpc('host_complete_tile', { p_tile: tile, p_proof: proof })
export const undoTile = (tile: string) => writeRpc('host_undo_tile', { p_tile: tile })
export const rerollTile = (tile: string) => writeRpc('host_reroll_tile', { p_tile: tile })

export const saveTeam = (id: string | null, name: string, color: string) =>
  readRpc<string>('host_save_team', { p_id: id, p_name: name, p_color: color })
export const deleteTeam = (id: string) => writeRpc('host_delete_team', { p_id: id })
export const saveRoster = (team: string, players: RosterEntry[]) =>
  writeRpc('host_save_roster', { p_team: team, p_players: players })

export const getConfig = () => readRpc<EventConfig>('host_get_config')
export const setConfig = (config: EventConfig) => writeRpc('host_set_config', {
  p_start: config.start_at,
  p_end: config.end_at,
  p_center_task: config.center_task,
})
export const getLog = (limit = 200) => readRpc<LogEntry[]>('host_get_log', { p_limit: limit })
