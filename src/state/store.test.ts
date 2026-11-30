import { describe, it, expect } from 'vitest'
import { applyTileChange, liveQueue, type State } from './store'
import type { Tile } from '../lib/types'

const tile = (o: Partial<Tile> = {}): Tile => ({
  id: 't1', team_id: 'a', r: 3, c: 3, label: 'L', fill: '#000', accent: '#fff',
  points: 1, fx: false, task: 'x', unlocked_at: '', completed_at: null, proof_url: null, ...o,
})
const base = (tiles: Tile[] = []): State => ({ teams: [], players: [], tiles, times: null, queue: [] })

describe('applyTileChange', () => {
  it('completion queues complete seq', () => {
    const s = applyTileChange(base([tile()]), { eventType: 'UPDATE', new: tile({ completed_at: 'now' }) }, 1000)
    expect(s.queue).toHaveLength(1)
    expect(s.queue[0]).toMatchObject({ kind: 'complete', teamId: 'a', unlocked: [], at: 1000 })
    expect(s.tiles[0].completed_at).toBe('now')
  })
  it('insert after completion joins unlocked', () => {
    let s = applyTileChange(base([tile()]), { eventType: 'UPDATE', new: tile({ completed_at: 'now' }) }, 1000)
    s = applyTileChange(s, { eventType: 'INSERT', new: tile({ id: 't2', r: 3, c: 4 }) }, 1500)
    expect(s.queue).toHaveLength(1)
    const q = s.queue[0]
    expect(q.kind === 'complete' && q.unlocked.map(t => t.id)).toEqual(['t2'])
    expect(s.tiles).toHaveLength(2)
  })
  it('late insert queues reroll', () => {
    let s = applyTileChange(base([tile()]), { eventType: 'UPDATE', new: tile({ completed_at: 'now' }) }, 1000)
    s = applyTileChange(s, { eventType: 'INSERT', new: tile({ id: 't2' }) }, 5000)
    expect(s.queue.map(q => q.kind)).toEqual(['complete', 'reroll'])
  })
  it('task change queues reroll', () => {
    const s = applyTileChange(base([tile()]), { eventType: 'UPDATE', new: tile({ task: 'y' }) }, 1000)
    expect(s.queue).toMatchObject([{ kind: 'reroll', at: 1000 }])
  })
  it('delete removes tile without seq', () => {
    const s = applyTileChange(base([tile()]), { eventType: 'DELETE', old: { id: 't1' } }, 1000)
    expect(s.tiles).toEqual([])
    expect(s.queue).toEqual([])
  })
  it('drops stale events', () => {
    const s = applyTileChange(base([tile()]), { eventType: 'UPDATE', new: tile({ completed_at: 'now' }) }, 0)
    expect(liveQueue(s.queue, 11_000)).toEqual([])
    expect(liveQueue(s.queue, 9_000)).toHaveLength(1)
  })
})
