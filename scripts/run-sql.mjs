import { readFileSync } from 'node:fs'
import pg from 'pg'

process.loadEnvFile('.env.staging')
const c = new pg.Client({ connectionString: process.env.STAGING_DB_URL, ssl: { rejectUnauthorized: false } })
await c.connect()
try { await c.query(readFileSync(process.argv[2], 'utf8')) } finally { await c.end() }
