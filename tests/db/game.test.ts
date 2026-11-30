// @vitest-environment node
import { describe, it, expect } from 'vitest'
import type pg from 'pg'
import { withTx, asAnon, asHost, setEvent } from './helpers'
import { makeTeam, tileAt } from './fixtures'

// Host session with a running event and one team.
async function setup(c: pg.Client) {
  const team = await makeTeam(c)
  await setEvent(c, -1, 24)
  await asHost(c)
  return team
}
async function idAt(c: pg.Client, team: string, r: number, col: number) {
  const t = await tileAt(c, team, r, col)
  if (!t) throw new Error(`no tile at ${r},${col}`)
  return t.id
}
const complete = async (c: pg.Client, team: string, r: number, col: number, proof: string | null = null) =>
  c.query('select public.host_complete_tile($1, $2)', [await idAt(c, team, r, col), proof])
const undo = async (c: pg.Client, team: string, r: number, col: number) =>
  c.query('select public.host_undo_tile($1)', [await idAt(c, team, r, col)])
const reroll = async (c: pg.Client, team: string, r: number, col: number) =>
  c.query('select public.host_reroll_tile($1)', [await idAt(c, team, r, col)])
async function chain(c: pg.Client, team: string, coords: [number, number][]) {
  for (const [r, col] of coords) await complete(c, team, r, col)
}
// A raised exception aborts the tx; isolate it in a savepoint.
async function rejects(c: pg.Client, p: () => Promise<unknown>, re: RegExp) {
  await c.query('savepoint s')
  await expect(p()).rejects.toThrow(re)
  await c.query('rollback to savepoint s')
}
const tileCount = async (c: pg.Client, team: string) =>
  (await c.query('select count(*)::int n from tiles where team_id = $1', [team])).rows[0].n as number
// Read private tables as postgres, then return to the host role (jwt claims persist).
async function asPg<T>(c: pg.Client, sql: string, params: unknown[]): Promise<T[]> {
  await c.query('reset role')
  const { rows } = await c.query(sql, params)
  await c.query('set local role authenticated')
  return rows
}

describe('game functions', () => {
  it('completing center unlocks 4 Easy tiles', () => withTx(async c => {
    const team = await setup(c)
    await complete(c, team, 3, 3)
    const tiles = []
    for (const [r, col] of [[2, 3], [4, 3], [3, 2], [3, 4]]) tiles.push(await tileAt(c, team, r, col))
    for (const t of tiles) expect(t?.points).toBe(2)
    expect(new Set(tiles.map(t => t!.task)).size).toBe(4)
    expect(await tileCount(c, team)).toBe(5)
  }))

  it('ring is chebyshev', () => withTx(async c => {
    const team = await setup(c)
    await chain(c, team, [[3, 3], [2, 3], [2, 2], [1, 2]])
    expect((await tileAt(c, team, 1, 1))?.points).toBe(3)
    expect((await tileAt(c, team, 0, 2))?.points).toBe(4)
  }))

  it('no duplicate tasks within a team', () => withTx(async c => {
    const team = await setup(c)
    await chain(c, team, [[3, 3], [2, 3], [4, 3], [3, 2], [3, 4]])
    const [row] = await asPg<{ n: number; d: number }>(c,
      `select count(*)::int n, count(distinct tt.task_id)::int d
       from private.tile_tasks tt join public.tiles t on t.id = tt.tile_id where t.team_id = $1`, [team])
    expect(row.n).toBeGreaterThanOrEqual(12)
    expect(row.d).toBe(row.n)
  }))

  it('edge tile does not unlock outside grid', () => withTx(async c => {
    const team = await setup(c)
    await chain(c, team, [[3, 3], [2, 3], [1, 3], [0, 3]])
    expect(await tileAt(c, team, -1, 3)).toBeNull()
    expect((await c.query('select count(*)::int n from tiles where team_id = $1 and r < 0', [team])).rows[0].n).toBe(0)
  }))

  it('corner unlocks two hidden tiles', () => withTx(async c => {
    const team = await setup(c)
    await chain(c, team, [[3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1], [0, 0]])
    for (const [r, col] of [[-1, 0], [0, -1]]) {
      const t = await tileAt(c, team, r, col)
      expect(t?.points).toBe(5)
      expect(t?.fx).toBe(true)
    }
  }))

  it('hidden tile completion unlocks nothing', () => withTx(async c => {
    const team = await setup(c)
    await chain(c, team, [[3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1], [0, 0]])
    const before = await tileCount(c, team)
    await complete(c, team, -1, 0)
    expect(await tileCount(c, team)).toBe(before)
  }))

  it('complete twice rejects second', () => withTx(async c => {
    const team = await setup(c)
    await complete(c, team, 3, 3)
    const before = await tileCount(c, team)
    await rejects(c, () => complete(c, team, 3, 3), /already completed/)
    expect(await tileCount(c, team)).toBe(before)
    const [row] = await asPg<{ n: number }>(c,
      `select count(*)::int n from private.action_log where team_id = $1 and action = 'complete'`, [team])
    expect(row.n).toBe(1)
  }))

  it('rejects before start and after end', () => withTx(async c => {
    const team = await setup(c)
    for (const [s, e] of [[1, 2], [-2, -1]]) {
      await c.query('reset role')
      await setEvent(c, s, e)
      await asHost(c)
      await rejects(c, () => complete(c, team, 3, 3), /event not running/)
    }
  }))

  it('rejects non-http proof', () => withTx(async c => {
    const team = await setup(c)
    await rejects(c, () => complete(c, team, 3, 3, 'javascript:alert(1)'), /invalid proof url/)
    await complete(c, team, 3, 3, 'https://discord.com/x')
    expect((await tileAt(c, team, 3, 3))?.proof_url).toBe('https://discord.com/x')
  }))

  it('undo removes orphaned unlocked tiles', () => withTx(async c => {
    const team = await setup(c)
    await complete(c, team, 3, 3)
    await undo(c, team, 3, 3)
    expect(await tileCount(c, team)).toBe(1)
    const center = await tileAt(c, team, 3, 3)
    expect(center?.completed_at).toBeNull()
    expect(center?.proof_url).toBeNull()
  }))

  it('undo keeps tile still reachable', () => withTx(async c => {
    const team = await setup(c)
    await chain(c, team, [[3, 3], [2, 3], [3, 2]])
    await undo(c, team, 2, 3)
    expect(await tileAt(c, team, 1, 3)).toBeNull()
    expect(await tileAt(c, team, 2, 4)).toBeNull()
    expect(await tileAt(c, team, 2, 2)).not.toBeNull()
    expect((await tileAt(c, team, 2, 3))?.completed_at).toBeNull()
  }))

  it('undo blocked when it disconnects completed tiles', () => withTx(async c => {
    const team = await setup(c)
    await chain(c, team, [[3, 3], [2, 3], [1, 3]])
    await rejects(c, () => undo(c, team, 2, 3), /undo blocked: undo outer tiles first/)
    expect((await tileAt(c, team, 2, 3))?.completed_at).not.toBeNull()
  }))

  it('undo allowed after end', () => withTx(async c => {
    const team = await setup(c)
    await complete(c, team, 3, 3)
    await c.query('reset role')
    await setEvent(c, -48, -1)
    await asHost(c)
    await undo(c, team, 3, 3)
    expect((await tileAt(c, team, 3, 3))?.completed_at).toBeNull()
    const [row] = await asPg<{ n: number }>(c,
      `select count(*)::int n from private.action_log where team_id = $1 and action = 'undo'`, [team])
    expect(row.n).toBe(1)
  }))

  it('reroll changes task, keeps tier', () => withTx(async c => {
    const team = await setup(c)
    await complete(c, team, 3, 3)
    const before = await tileAt(c, team, 2, 3)
    await reroll(c, team, 2, 3)
    const after = await tileAt(c, team, 2, 3)
    expect(after?.task).not.toBe(before?.task)
    expect(after?.points).toBe(before?.points)
    const [row] = await asPg<{ n: number }>(c,
      `select count(*)::int n from private.action_log where team_id = $1 and action = 'reroll'`, [team])
    expect(row.n).toBe(1)
  }))

  it('reroll rejects completed and center tiles', () => withTx(async c => {
    const team = await setup(c)
    await rejects(c, () => reroll(c, team, 3, 3), /center/)
    await chain(c, team, [[3, 3], [2, 3]])
    await rejects(c, () => reroll(c, team, 2, 3), /already completed/)
  }))

  it('pool exhausted rolls back', () => withTx(async c => {
    const team = await makeTeam(c)
    await c.query(`delete from private.tasks where tier = 1 and id not in (select id from private.tasks where tier = 1 order by id limit 3)`)
    await setEvent(c, -1, 24)
    await asHost(c)
    await rejects(c, () => complete(c, team, 3, 3), /task pool empty/)
    expect((await tileAt(c, team, 3, 3))?.completed_at).toBeNull()
    expect(await tileCount(c, team)).toBe(1)
  }))

  it('anon sees unlocked tasks only through tiles', () => withTx(async c => {
    await asAnon(c)
    const { fields } = await c.query('select * from tiles limit 0')
    expect(fields.map(f => f.name)).not.toContain('task_id')
  }))

  it('anon cannot execute host_ functions', () => withTx(async c => {
    await asAnon(c)
    for (const fn of ['host_complete_tile', 'host_undo_tile', 'host_reroll_tile']) {
      await rejects(c, () => c.query(`select public.${fn}(gen_random_uuid())`), /permission denied/)
    }
  }))

  it('non-host authenticated user is not allowed', () => withTx(async c => {
    const team = await setup(c)
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: '00000000-0000-0000-0000-0000000000aa', role: 'authenticated' })])
    await rejects(c, () => complete(c, team, 3, 3), /not allowed/)
  }))

  it('anon can read event_times', () => withTx(async c => {
    await asAnon(c)
    const { rows } = await c.query('select * from public.event_times()')
    expect(rows).toHaveLength(1)
    expect(Object.keys(rows[0]).sort()).toEqual(['end_at', 'start_at'])
  }))
})
