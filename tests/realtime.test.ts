// @vitest-environment node
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import pg from 'pg'
import { afterAll, expect, test } from 'vitest'

// .env.test also defines VITE_* and wins over loadEnvFile, so parse staging explicitly
const env = parseEnv(readFileSync('.env.staging', 'utf8'))
const name = `rt-test-${Date.now()}`
const db = new pg.Client({ connectionString: env.STAGING_DB_URL, ssl: { rejectUnauthorized: false } })
const sb = createClient(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_ANON_KEY!)

afterAll(async () => {
  await sb.removeAllChannels()
  await db.query('delete from public.teams where name = $1', [name]).catch(() => {})
  await db.end()
})

test('anon receives INSERT of unlocked tile only', async () => {
  await db.connect()
  const got: string[] = []
  await new Promise<void>((res, rej) => {
    sb.channel('rt-test')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tiles' }, p => got.push(p.new.label))
      .subscribe(s => { if (s === 'SUBSCRIBED') res(); else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') rej(new Error(s)) })
  })
  await new Promise(r => setTimeout(r, 2000)) // SUBSCRIBED fires before the change stream is live
  const { rows: [t] } = await db.query(`insert into public.teams (name, color) values ($1, '#000') returning id`, [name])
  const ins = (label: string, c: number, when: string) => db.query(
    `insert into public.tiles (team_id, r, c, label, fill, accent, points, task, unlocked_at)
     values ($1, 0, $2, $3, '#000', '#fff', 2, 'x', now() + $4::interval)`, [t.id, c, label, when])
  await ins('past', 0, '-1 hour')
  await ins('future', 1, '1 hour')
  await new Promise(r => setTimeout(r, 5000))
  expect(got).toEqual(['past'])
}, 20000)
