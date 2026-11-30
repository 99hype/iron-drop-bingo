import type { Team, Player, Tile, EventTimes } from '../lib/types'

export type Seq =
  | { kind: 'complete'; teamId: string; tile: Tile; unlocked: Tile[]; at: number }
  | { kind: 'reroll'; tile: Tile; at: number }
export type State = { teams: Team[]; players: Player[]; tiles: Tile[]; times: EventTimes | null; queue: Seq[] }
type Ev = { eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new?: Tile; old?: { id: string } }

const JOIN_MS = 4000
const MAX_QUEUE = 5



function apply(s: State, ev: Ev, now: number): State {
  if (ev.eventType === 'DELETE') {
    return { ...s, tiles: s.tiles.filter(t => t.id !== ev.old?.id) }
  }
  const t = ev.new
  if (!t) return s
  const prev = s.tiles.find(x => x.id === t.id)
  const tiles = prev ? s.tiles.map(x => (x.id === t.id ? t : x)) : [...s.tiles, t]

  if (ev.eventType === 'UPDATE') {
    if (!t.completed_at) {
      return prev && prev.task !== t.task
        ? { ...s, tiles, queue: [...s.queue, { kind: 'reroll', tile: t, at: now }] }
        : { ...s, tiles }
    }
    if (prev?.completed_at) return { ...s, tiles }
    return { ...s, tiles, queue: [...s.queue, { kind: 'complete', teamId: t.team_id, tile: t, unlocked: [], at: now }] }
  }

  // INSERT: join the team's just-queued completion, else a plain reel spin
  let idx = -1
  for (let i = s.queue.length - 1; i >= 0; i--) {
    const e = s.queue[i]
    if (e.kind === 'complete' && e.teamId === t.team_id) { idx = i; break }
  }
  const e = s.queue[idx]
  if (e && e.kind === 'complete' && now - e.at < JOIN_MS) {
    const queue = s.queue.map((x, i) => (i === idx ? { ...e, unlocked: [...e.unlocked, t] } : x))
    return { ...s, tiles, queue }
  }
  return { ...s, tiles, queue: [...s.queue, { kind: 'reroll', tile: t, at: now }] }
}

export function applyTileChange(s: State, ev: Ev, now: number): State {
  const r = apply(s, ev, now)
  return r.queue.length > MAX_QUEUE ? { ...r, queue: r.queue.slice(-MAX_QUEUE) } : r
}
