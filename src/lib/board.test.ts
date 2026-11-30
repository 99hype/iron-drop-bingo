import { describe, it, expect } from 'vitest'
import { bounds, score, feed } from './board'
import type { Team, Tile } from './types'

const t = (o: Partial<Tile>): Tile => ({
  id: 'x', team_id: 'a', r: 0, c: 0, label: '', fill: '', accent: '', points: 1,
  fx: false, task: '', unlocked_at: '', completed_at: null, proof_url: null, ...o,
})
const teams: Team[] = [{ id: 'a', name: 'A', color: '#f00', sort: 0 }]

describe('board', () => {
  it('bounds of plain board is 0..6', () => {
    expect(bounds([t({ r: 3, c: 3 })])).toEqual({ minR: 0, maxR: 6, minC: 0, maxC: 6 })
    expect(bounds([])).toEqual({ minR: 0, maxR: 6, minC: 0, maxC: 6 })
  })
  it('bounds expands to -1 and 7', () => {
    expect(bounds([t({ r: -1, c: 2 }), t({ r: 2, c: 7 })])).toEqual({ minR: -1, maxR: 6, minC: 0, maxC: 7 })
  })
  it('score sums only completed', () => {
    const tiles = [
      t({ points: 2, completed_at: '2026-12-10T00:00:00Z' }),
      t({ points: 3, completed_at: '2026-12-11T00:00:00Z' }),
      t({ points: 5 }),
      t({ team_id: 'b', points: 4, completed_at: '2026-12-11T00:00:00Z' }),
    ]
    expect(score(tiles, 'a')).toBe(5)
  })
  it('feed newest first and limited', () => {
    const tiles = [
      t({ id: '1', completed_at: '2026-12-10T00:00:00Z' }),
      t({ id: '2', completed_at: '2026-12-12T00:00:00Z' }),
      t({ id: '3', completed_at: '2026-12-11T00:00:00Z' }),
      t({ id: '4' }),
    ]
    expect(feed(tiles, teams).map((e) => e.tile.id)).toEqual(['2', '3', '1'])
    expect(feed(tiles, teams, 2)).toHaveLength(2)
    expect(feed(tiles, teams)[0].team.id).toBe('a')
  })
})
