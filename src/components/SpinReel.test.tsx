import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import SpinReel from './SpinReel'
import type { Tile } from '../lib/types'

const tile = { id: 't', team_id: 'a', r: 0, c: 0, label: 'L', fill: '#000', accent: '#fff', points: 2, fx: false,
  task: 'Obtain a Dragon Axe', unlocked_at: '', completed_at: null, proof_url: null } as Tile

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('SpinReel', () => {
  it('reel never shows task text before done', () => {
    const onDone = vi.fn()
    const { container } = render(<SpinReel tile={tile} big={false} onDone={onDone} />)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.queryByText(tile.task)).toBeNull()
    expect(container.innerHTML).not.toContain(tile.task)
    act(() => { vi.advanceTimersByTime(1500) })
    expect(screen.queryByText(tile.task)).not.toBeNull()
    act(() => { vi.advanceTimersByTime(3000) })
    expect(onDone).toHaveBeenCalledTimes(1)
  })
  it('big reel lasts longer', () => {
    render(<SpinReel tile={tile} big onDone={() => {}} />)
    act(() => { vi.advanceTimersByTime(2500) })
    expect(screen.queryByText(tile.task)).toBeNull()
    act(() => { vi.advanceTimersByTime(2000) })
    expect(screen.queryByText(tile.task)).not.toBeNull()
  })
})
