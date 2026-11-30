// @vitest-environment node
import { describe, it, expect } from 'vitest'
import type pg from 'pg'
import { withTx, asAnon } from './helpers'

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
})
