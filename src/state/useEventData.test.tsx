import { StrictMode } from 'react'
import { renderHook } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

const topics: string[] = []
vi.mock('../lib/supabase', () => {
  const q = () => {
    const r: any = { data: [], error: null }
    r.order = () => r
    r.then = (f: any) => Promise.resolve({ data: [], error: null }).then(f)
    return r
  }
  const channel = (topic: string) => {
    topics.push(topic)
    const ch: any = { on: () => ch, subscribe: () => ch }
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
})
