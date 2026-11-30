import { cleanup, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { completeTile } from './hostApi'
import HostPage from './HostPage'

const { rpc, getSession } = vi.hoisted(() => ({
  rpc: vi.fn(),
  getSession: vi.fn(),
}))

vi.mock('../../lib/supabase', () => ({
  supabase: { rpc, auth: { getSession } },
}))

beforeEach(() => {
  vi.resetAllMocks()
})

afterEach(cleanup)

test('maps rpc error to message', async () => {
  rpc.mockResolvedValue({ error: { message: 'invalid proof url' }, status: 400 })

  await expect(completeTile('tile-id', ' https://example.com/proof ')).resolves.toEqual({
    ok: false,
    expired: false,
    message: 'invalid proof url',
  })
  expect(rpc).toHaveBeenCalledWith('host_complete_tile', {
    p_tile: 'tile-id',
    p_proof: ' https://example.com/proof ',
  })
})

test('expired session prompts login', async () => {
  rpc.mockResolvedValue({ error: { message: 'Unauthorized' }, status: 401 })
  await expect(completeTile('tile-id')).resolves.toEqual({
    ok: false,
    expired: true,
    message: 'Session expired — log in again',
  })

  getSession.mockResolvedValue({ data: { session: {} }, error: null })
  rpc.mockResolvedValueOnce({
    data: { start_at: '2026-12-09T00:00:00Z', end_at: '2026-12-22T23:59:00Z', center_task: 'Test task' },
    error: null,
  })
  render(createElement(HostPage, {
    data: { teams: [], players: [], tiles: [], times: null, queue: [], shift: vi.fn(), refresh: vi.fn() },
  }))

  await screen.findByRole('heading', { name: 'Action log' })
  expect(await screen.findByLabelText('Password')).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toBe('Session expired — log in again')
})
