import { StrictMode } from 'react'
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

const topics: string[] = []
let tileCb: any
vi.mock('../lib/supabase', () => {
  const q = () => {
    const r: any = { data: [], error: null }
    r.order = () => r
    r.then = (f: any) => Promise.resolve({ data: [], error: null }).then(f)
    return r
  }
  const channel = (topic: string) => {
    topics.push(topic)
    const ch: any = { on: (_t: any, o: any, cb: any) => { if (o.table === 'tiles') tileCb = cb; return ch }, subscribe: () => ch }
    return ch
  }
  return { supabase: { from: () => ({ select: q }), rpc: q, channel, removeChannel: async () => {} } }
})

import { useEventData } from './useEventData'

describe('useEventData', () => {
  it('survives StrictMode remount with distinct channel topics', () => {
    expect(() => renderHook(() => useEventData(), { wrapper: StrictMode })).not.toThrow()
    expect(topics.length).toBeGreaterThanOrEqual(2)
    expect(new Set(topics).size).toBe(topics.length)
  })
  it('clears queue on hidden to visible, not on plain visible', async () => {
    const { result } = renderHook(() => useEventData())
    const vis = (v: string) => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }
    const t = { id: 'x', team_id: 'a', task: 'x', completed_at: '2026-01-01' }
    act(() => { tileCb({ eventType: 'UPDATE', new: { ...t, completed_at: null } }) })
    act(() => { tileCb({ eventType: 'UPDATE', new: t }) })
    expect(result.current.queue).toHaveLength(1)
    await act(async () => { vis('visible') })
    expect(result.current.queue).toHaveLength(1)
    await act(async () => { vis('hidden') })
    await act(async () => { vis('visible') })
    expect(result.current.queue).toHaveLength(0)
  })
})
