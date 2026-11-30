// @vitest-environment node
import { describe, it, expect } from 'vitest'
import type pg from 'pg'
import { withTx, asAnon, asHost, setEvent } from './helpers'

async function seedTeam(c: pg.Client) {
  const { rows } = await c.query(`insert into teams(name,color,sort) values ('T','#fff',1) returning id`)
  return rows[0].id as string
}
const tile = (c: pg.Client, team: string, r: number, when: string) =>
  c.query(
    `insert into tiles(team_id,r,c,label,fill,accent,points,fx,task,unlocked_at) values ($1,$2,0,'l','#000','#111',1,false,'t',${when})`,
    [team, r])

describe('db access', () => {
  it('anon reads teams and players', () => withTx(async c => {
    await asAnon(c)
    await c.query('select * from teams')
    await c.query('select * from players')
  }))

  it('anon sees only tiles with unlocked_at <= now()', () => withTx(async c => {
    const team = await seedTeam(c)
    await tile(c, team, 0, `now() - interval '1 hour'`)
    await tile(c, team, 1, `now() + interval '1 hour'`)
    await asAnon(c)
    const { rows } = await c.query('select count(*)::int n from tiles where team_id = $1', [team])
    expect(rows[0].n).toBe(1)
  }))

  it('anon cannot read private tables', () => withTx(async c => {
    await asAnon(c)
    await expect(c.query('select * from private.tasks')).rejects.toThrow(/permission denied/)
  }))

  it('anon cannot insert/update/delete public tables', () => withTx(async c => {
    const team = await seedTeam(c)
    await tile(c, team, 0, `now() - interval '1 hour'`)
    await asAnon(c)
    for (const sql of [
      `insert into teams(name,color,sort) values ('x','#fff',2)`,
      `update tiles set points = 99`,
      `delete from tiles`,
    ]) {
      await c.query('savepoint s')
      const res = await c.query(sql).then(r => r.rowCount, () => 0)
      expect(res).toBe(0)
      await c.query('rollback to savepoint s')
    }
  }))

  it('anon cannot execute newly created public functions', () => withTx(async c => {
    await c.query('create function public.probe_fn() returns int language sql as $$ select 1 $$')
    await asAnon(c)
    await expect(c.query('select public.probe_fn()')).rejects.toThrow(/permission denied/)
  }))

  describe('assert_host', () => {
    const run = (c: pg.Client) => c.query('select private.assert_host()')
    const HOST = '00000000-0000-0000-0000-000000000057'
    it('raises for anon', () => withTx(async c => {
      await c.query('update private.event_config set host_user_id = $1', [HOST])
      await c.query(`select set_config('request.jwt.claims','',true)`)
      await expect(run(c)).rejects.toThrow(/not allowed/)
    }))
    it('raises for non-host user', () => withTx(async c => {
      await c.query('update private.event_config set host_user_id = $1', [HOST])
      await c.query(`select set_config('request.jwt.claims',$1,true)`, [JSON.stringify({ sub: '00000000-0000-0000-0000-0000000000aa' })])
      await expect(run(c)).rejects.toThrow(/not allowed/)
    }))
    it('raises when host_user_id unset', () => withTx(async c => {
      await c.query('update private.event_config set host_user_id = null')
      await c.query(`select set_config('request.jwt.claims','',true)`)
      await expect(run(c)).rejects.toThrow(/not allowed/)
    }))
    it('passes for host', () => withTx(async c => {
      await asHost(c)
      await c.query('reset role') // authenticated has no execute on it; claims stay set
      await run(c)
    }))
  })

  it('setEvent shifts start/end relative to now', () => withTx(async c => {
    await setEvent(c, -2, 5)
    const { rows } = await c.query(`select round(extract(epoch from start_at - now())/3600)::int s, round(extract(epoch from end_at - now())/3600)::int e from private.event_config`)
    expect(rows[0]).toEqual({ s: -2, e: 5 })
  }))
})
