// @vitest-environment node
import { describe, it, expect } from 'vitest'
import type pg from 'pg'
import { withTx, asAnon, asHost, setEvent } from './helpers'
import { makeTeam } from './fixtures'

async function rejects(c: pg.Client, p: () => Promise<unknown>, re: RegExp) {
  await c.query('savepoint s')
  await expect(p()).rejects.toThrow(re)
  await c.query('rollback to savepoint s')
}
const save = async (c: pg.Client, id: string | null, name: string, color = '#aabbcc') =>
  (await c.query('select public.host_save_team($1, $2, $3) id', [id, name, color])).rows[0].id as string
async function asPg<T>(c: pg.Client, sql: string, params: unknown[] = []): Promise<T[]> {
  await c.query('reset role')
  const { rows } = await c.query(sql, params)
  await c.query('set local role authenticated')
  return rows
}

describe('admin functions', () => {
  it('creates team with hidden-until-start center', () => withTx(async c => {
    await setEvent(c, 24, 48)
    await asHost(c)
    const id = await save(c, null, 'Alpha')
    await c.query('reset role'); await asAnon(c)
    expect((await c.query('select 1 from tiles where team_id = $1', [id])).rowCount).toBe(0)
    const [t] = await asPg<{ ok: boolean; r: number; points: number }>(c,
      `select t.unlocked_at = e.start_at and t.task = e.center_task ok, t.r, t.points
       from tiles t, private.event_config e where t.team_id = $1`, [id])
    expect(t).toMatchObject({ ok: true, r: 3, points: 1 })
  }))

  it('fifth team rejected', () => withTx(async c => {
    await setEvent(c, 24, 48)
    await asHost(c)
    for (let i = 0; i < 4; i++) await save(c, null, `T${i}`)
    await rejects(c, () => save(c, null, 'T5'), /max 4 teams/)
  }))

  it('create and delete locked after start; rename works', () => withTx(async c => {
    await c.query('delete from teams')
    const team = await makeTeam(c)
    await setEvent(c, -1, 24)
    await asHost(c)
    await rejects(c, () => save(c, null, 'Late'), /event already started/)
    await rejects(c, () => c.query('select public.host_delete_team($1)', [team]), /event already started/)
    await save(c, team, 'Renamed', '#112233')
    const [t] = await asPg<{ name: string; color: string }>(c, 'select name, color from teams where id = $1', [team])
    expect(t).toEqual({ name: 'Renamed', color: '#112233' })
  }))

  it('delete before start removes team', () => withTx(async c => {
    await setEvent(c, 24, 48)
    await asHost(c)
    const id = await save(c, null, 'Gone')
    await c.query('select public.host_delete_team($1)', [id])
    expect((await asPg(c, 'select 1 from teams where id = $1', [id])).length).toBe(0)
    await rejects(c, () => c.query('select public.host_delete_team($1)', [id]), /team not found/)
  }))

  it('roster replace', () => withTx(async c => {
    await setEvent(c, 24, 48)
    await asHost(c)
    const id = await save(c, null, 'R')
    const put = (p: unknown) => c.query('select public.host_save_roster($1, $2::jsonb)', [id, JSON.stringify(p)])
    await put([{ rsn: 'a', is_captain: true }, { rsn: 'b', is_captain: false }, { rsn: 'c' }])
    await put([{ rsn: 'x', is_captain: false }, { rsn: 'y', is_captain: true }])
    const rows = await asPg<{ rsn: string; is_captain: boolean }>(c,
      'select rsn, is_captain from players where team_id = $1 order by rsn', [id])
    expect(rows).toEqual([{ rsn: 'x', is_captain: false }, { rsn: 'y', is_captain: true }])
  }))

  it('validates lengths, colors, verbatim storage', () => withTx(async c => {
    await setEvent(c, 24, 48)
    await asHost(c)
    await rejects(c, () => save(c, null, 'x'.repeat(33)), /invalid name/)
    await rejects(c, () => save(c, null, '   '), /invalid name/)
    await rejects(c, () => save(c, null, 'ok', 'red; background:url(x)'), /invalid color/)
    const id = await save(c, null, 'ok')
    const put = (rsn: string) => c.query('select public.host_save_roster($1, $2::jsonb)', [id, JSON.stringify([{ rsn }])])
    await rejects(c, () => put(''), /invalid rsn/)
    await rejects(c, () => put('x'.repeat(13)), /invalid rsn/)
    await put('<b>x</b>')
    const [p] = await asPg<{ rsn: string }>(c, 'select rsn from players where team_id = $1', [id])
    expect(p.rsn).toBe('<b>x</b>')
  }))

  it('set_config moves center tiles', () => withTx(async c => {
    await setEvent(c, 24, 48)
    await asHost(c)
    const id = await save(c, null, 'C')
    const s = new Date(Date.now() + 72 * 3600e3), e = new Date(Date.now() + 96 * 3600e3)
    await c.query('select public.host_set_config($1, $2, $3)', [s, e, 'New center'])
    const [t] = await asPg<{ unlocked_at: Date; task: string }>(c, 'select unlocked_at, task from tiles where team_id = $1', [id])
    expect(t.unlocked_at.getTime()).toBe(s.getTime())
    expect(t.task).toBe('New center')
    const cfg = (await c.query('select public.host_get_config() cfg')).rows[0].cfg
    expect(cfg.center_task).toBe('New center')
    await rejects(c, () => c.query('select public.host_set_config($1, $2, $3)', [e, s, 'x']), /invalid times/)
  }))

  it('log readable by host only, newest first', () => withTx(async c => {
    await setEvent(c, 24, 48)
    await asHost(c)
    const id = await save(c, null, 'L1')
    await save(c, id, 'L2')
    const { rows } = await c.query('select * from public.host_get_log(10)')
    expect(rows.slice(0, 2).map(r => r.action)).toEqual(['team_update', 'team_create'])
    expect(rows[0].team_name).toBe('L2')
    await c.query('reset role'); await asAnon(c)
    await expect(c.query('select * from public.host_get_log()')).rejects.toThrow()
  }))
})
