import { render } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import Board from './Board'
import type { Team, Tile } from '../lib/types'

const team: Team = { id: 't1', name: 'Alpha', color: '#aa3322', sort: 0 }
const mk = (r: number, c: number): Tile => ({
  id: `${r},${c}`, team_id: 't1', r, c, label: `L${r}${c}`, fill: '#111111', accent: '#eeeeee',
  points: 2, fx: false, task: 'x', unlocked_at: '2026-12-09T00:00:00Z', completed_at: null, proof_url: null,
})
const plain = () => Array.from({ length: 49 }, (_, i) => mk(Math.floor(i / 7), i % 7))
const cells = (el: HTMLElement) => el.querySelectorAll('[data-cell]')

describe('Board', () => {
  it('renders 49 cells for plain board', () => {
    const { container } = render(<Board tiles={plain()} team={team} size="full" />)
    expect(cells(container)).toHaveLength(49)
  })
  it('grows to 9 columns when a tile at c=-1 and c=7 exists', () => {
    const { container } = render(<Board tiles={[...plain(), mk(3, -1), mk(3, 7)]} team={team} size="full" />)
    expect((container.firstElementChild as HTMLElement).style.gridTemplateColumns).toContain('repeat(9,')
  })
  it('no empty cells outside grid', () => {
    const { container } = render(<Board tiles={[...plain(), mk(3, -1), mk(3, 7)]} team={team} size="full" />)
    expect(cells(container)).toHaveLength(51)
  })
  it('shows fog cells with a mystery center when no tiles', () => {
    const { container } = render(<Board tiles={[]} team={team} size="mini" />)
    expect(container.querySelectorAll('.fog')).toHaveLength(49)
    expect(container.textContent).toBe('?')
  })
})
