import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { SequenceHost } from './Sequence'
import type { Tile } from '../lib/types'
import type { Seq } from '../state/store'

const tile = { id: 't', team_id: 'a', r: 0, c: 0, label: 'L', fill: '#000', accent: '#fff', points: 2, fx: false,
  task: 'Obtain a Dragon Axe', unlocked_at: '', completed_at: null, proof_url: null } as Tile
const seq: Seq = { kind: 'reroll', tile, at: 1 }
const data = (queue: Seq[], shift = vi.fn()) => ({ queue, teams: [], players: [], tiles: [], times: null, shift }) as any

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('SequenceHost', () => {
  it('playing seq survives the queue emptying underneath', () => {
    const shift = vi.fn()
    const { rerender } = render(<SequenceHost data={data([seq], shift)} />)
    act(() => { vi.advanceTimersByTime(1000) })
    rerender(<SequenceHost data={data([], shift)} />)
    act(() => { vi.advanceTimersByTime(1500) })
    expect(screen.queryByText(tile.task)).not.toBeNull()
    expect(shift).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(2000) })
    expect(screen.queryByText(tile.task)).toBeNull()
  })
})
