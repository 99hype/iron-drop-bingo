import pg from 'pg'

const HOST_ID = '00000000-0000-0000-0000-000000000057'

export async function withTx(fn: (c: pg.Client) => Promise<void>): Promise<void> {
  process.loadEnvFile('.env.staging')
  const c = new pg.Client({ connectionString: process.env.STAGING_DB_URL, ssl: { rejectUnauthorized: false } })
  await c.connect()
  try {
    await c.query('begin')
    await fn(c)
  } finally {
    await c.query('rollback').catch(() => {})
    await c.end()
  }
}

export const asAnon = async (c: pg.Client) => { await c.query('set local role anon') }

// Must run as postgres (before any role switch): points host_user_id at HOST_ID inside the tx.
export async function asHost(c: pg.Client) {
  await c.query('update private.event_config set host_user_id = $1', [HOST_ID])
  await c.query('set local role authenticated')
  await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: HOST_ID, role: 'authenticated' })])
}

export async function setEvent(c: pg.Client, startOffsetHours: number, endOffsetHours: number) {
  await c.query(
    `update private.event_config set start_at = now() + make_interval(hours => $1), end_at = now() + make_interval(hours => $2)`,
    [startOffsetHours, endOffsetHours])
}
