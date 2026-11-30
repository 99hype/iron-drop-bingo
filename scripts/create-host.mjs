// Usage: node scripts/create-host.mjs <project-ref> <env-file> <PASSWORD_VAR> [DB_URL_VAR]
// Creates (or updates) the host auth user and points private.event_config.host_user_id at it.
// PASSWORD_VAR: read from the environment / env-file; if missing, a random one is generated and appended to env-file.
// DB_URL_VAR (default STAGING_DB_URL): name of the variable holding the Postgres connection string.
// The service key is fetched from the Supabase CLI and kept in memory only.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { parseEnv } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import pg from 'pg'

const [ref, envFile, pwVar, dbVar = 'STAGING_DB_URL'] = process.argv.slice(2)
if (!ref || !envFile || !pwVar) { console.error('usage: node scripts/create-host.mjs <project-ref> <env-file> <PASSWORD_VAR> [DB_URL_VAR]'); process.exit(1) }

const file = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {}
const get = k => process.env[k] ?? file[k]
const email = get('VITE_HOST_EMAIL') ?? 'host@iron-drop-bingo.local'
const dbUrl = get(dbVar)
if (!dbUrl) { console.error(`${dbVar} not set`); process.exit(1) }

let password = get(pwVar)
if (!password) {
  password = randomBytes(24).toString('base64url') // 32 chars
  appendFileSync(envFile, `\n${pwVar}=${password}\n`)
  console.log(`Generated password, saved to ${envFile} as ${pwVar}`)
}
if (password.length < 24) { console.error('password must be 24+ characters'); process.exit(1) }
if (!file.VITE_HOST_EMAIL && !process.env.VITE_HOST_EMAIL) appendFileSync(envFile, `VITE_HOST_EMAIL=${email}\n`)

const keys = JSON.parse(execSync(`npx supabase projects api-keys --project-ref ${ref} -o json`, { encoding: 'utf8' }))
const secret = keys.find(k => k.type === 'secret' || k.name === 'service_role')?.api_key
if (!secret) { console.error('no secret/service_role key found'); process.exit(1) }

const admin = createClient(`https://${ref}.supabase.co`, secret, { auth: { persistSession: false } })
let { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
if (error) { // already exists: find it and reset the password
  const { data: list, error: e2 } = await admin.auth.admin.listUsers({ perPage: 1000 })
  const u = list?.users.find(x => x.email === email)
  if (e2 || !u) { console.error('createUser failed:', error.message); process.exit(1) }
  ;({ data, error } = await admin.auth.admin.updateUserById(u.id, { password, email_confirm: true }))
  if (error) { console.error(error.message); process.exit(1) }
}
const id = data.user.id

const c = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } })
await c.connect()
try {
  const r = await c.query('update private.event_config set host_user_id = $1 where id = 1', [id])
  if (r.rowCount !== 1) throw new Error('private.event_config row missing')
} finally { await c.end() }
console.log(`Host ${email} ready on ${ref}`)
