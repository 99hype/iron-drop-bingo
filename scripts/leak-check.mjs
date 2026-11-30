// Guard: nothing shipped or anon-readable may reveal task lists or hidden tiles.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const WORDS = /^(master|corner|reveal|tier)s?$/i
const ALLOWED_TOKENS = new Set(['revealOrder']) // React internal, nothing else
const SEED = 'supabase/seed/placeholder_tasks.sql'
const FINAL_CSV = 'supabase/seed/final_tasks.csv'

// Identifier words: `_`, `-`, digits and camelCase humps are boundaries (tier_id, pointsForTier).
const words = (tok) => tok.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[^A-Za-z]+/)

// Pure: returns human-readable hits for one text blob. `api` also forbids the word private.
export function scan(text, tasks = [], api = false) {
  const hits = []
  for (const tok of text.match(/[A-Za-z0-9_]+/g) ?? []) {
    if (ALLOWED_TOKENS.has(tok)) continue
    const w = words(tok).find((x) => WORDS.test(x) || (api && /^private$/i.test(x)))
    if (w) { hits.push(`forbidden word "${w}" in "${tok.slice(0, 40)}"`); break }
  }
  for (const t of tasks) if (text.includes(t)) hits.push(`task text "${t}"`)
  return hits
}

// Pure: service keys and service_role JWTs must never ship.
export function scanSecrets(text) {
  const hits = []
  if (/service_role/i.test(text)) hits.push('"service_role"')
  if (/sb_secret_[A-Za-z0-9_-]{8,}/.test(text)) hits.push('"sb_secret_"')
  for (const [, payload] of text.matchAll(/eyJ[\w-]+\.([\w-]+)\.[\w-]+/g)) {
    try { if (JSON.parse(Buffer.from(payload, 'base64url').toString()).role === 'service_role') hits.push('service_role JWT') } catch { /* not a JWT */ }
  }
  return hits
}

const unq = (t) => t.replace(/''/g, "'")

// Pure: task strings from the seed SQL. Throws if a tasks insert yields nothing.
export function parseSeedTasks(sql) {
  const out = []
  const center = sql.match(new RegExp(String.raw`center_task\)\s*values\s*\([^']*?'(?:[^']|'')*'\s*,\s*'(?:[^']|'')*'\s*,\s*'((?:[^']|'')*)'\s*\)`, 'i'))
  if (center) out.push(unq(center[1]))
  for (const st of sql.split(/;\s*\n/).filter((x) => /insert\s+into\s+private\.tasks/i.test(x))) {
    const before = out.length
    const suffix = st.match(new RegExp(String.raw`t\.label\s*\|\|\s*'((?:[^']|'')*)'\s*\|\|\s*n`, ''))?.[1]
    if (suffix !== undefined)
      for (const [, label, cnt] of st.matchAll(new RegExp(String.raw`\(\s*\d+\s*,\s*'((?:[^']|'')*)'\s*,\s*(\d+)\s*\)`, 'g')))
        for (let n = 1; n <= +cnt; n++) out.push(unq(`${label}${suffix}${n}`))
    for (const [, t] of st.matchAll(new RegExp(String.raw`\(\s*\d+\s*,\s*'((?:[^']|'')*)'\s*\)`, 'g'))) out.push(unq(t))
    if (out.length === before) throw new Error('tasks insert in seed produced no parsed task texts')
  }
  return out
}

// Pure: column 2+ of a "tier,task" CSV (quoted fields, "" escapes).
export function parseCsvTasks(csv) {
  return csv.split(/\r?\n/).slice(1).filter(Boolean).map((l) => {
    const rest = l.replace(/^[^,]*,/, '').trim()
    return rest.startsWith('"') ? rest.slice(1, rest.lastIndexOf('"')).replace(/""/g, '"') : rest
  }).filter(Boolean)
}

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

const results = []
const check = (name, ok, detail = '') => results.push({ name, ok, detail })

async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
  process.loadEnvFile(arg('--env', '.env.staging'))
  const url = process.env.VITE_SUPABASE_URL?.replace(/\/$/, '')
  const key = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing in env file')
  const csvs = [arg('--tasks'), existsSync(FINAL_CSV) ? FINAL_CSV : null].filter(Boolean)
  const tasks = [...parseSeedTasks(readFileSync(SEED, 'utf8')), ...csvs.flatMap((f) => parseCsvTasks(readFileSync(f, 'utf8')))]
  if (!tasks.length) throw new Error('no task texts parsed; refusing to run a toothless check')

  // Bundle
  const files = walk('dist')
  if (!files.length) throw new Error('dist/ is empty; build first')
  const maps = files.filter((f) => f.endsWith('.map'))
  check('bundle: no source maps', !maps.length, maps.join(', '))
  const bad = files.flatMap((f) => scan(readFileSync(f, 'utf8'), tasks).map((h) => `${f}: ${h}`))
  const leaked = files.flatMap((f) => scanSecrets(readFileSync(f, 'utf8')).map((h) => `${f}: ${h}`))
  check('bundle: no service keys', !leaked.length, leaked.join('; '))
  check(`bundle: ${files.length} files clean (${tasks.length} task texts)`, !bad.length, bad.join('; '))

  // API as anon
  const H = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  const get = (p) => fetch(url + p, { headers: H })

  let r = await get('/rest/v1/')
  let body = await r.text()
  if ([401, 404].includes(r.status)) check('rest: OpenAPI root', true, `status ${r.status}, not readable with publishable key (pass)`)
  else check('rest: OpenAPI root clean', r.ok && !scan(body, [], true).length, `status ${r.status} ${scan(body, [], true)}`)

  r = await get('/rest/v1/tiles?select=*')
  const rows = r.ok ? await r.json() : null
  const now = Date.now()
  check('rest: tiles only unlocked rows', Array.isArray(rows) && rows.every((t) => Date.parse(t.unlocked_at) <= now), `status ${r.status}, ${rows?.length} rows`)

  r = await fetch(`${url}/rest/v1/rpc/host_complete_tile`, { method: 'POST', headers: H, body: JSON.stringify({ p_tile: '00000000-0000-0000-0000-000000000000' }) })
  body = await r.text()
  check('rpc: host_complete_tile denied to anon', [401, 403, 404].includes(r.status) && !scan(body, [], true).length, `status ${r.status} ${scan(body, [], true)}`)

  r = await fetch(`${url}/graphql/v1`, { method: 'POST', headers: H, body: JSON.stringify({ query: '{ __schema { types { name fields { name } } } }' }) })
  body = await r.text()
  check('graphql: introspection clean', !scan(body, [], true).length, `status ${r.status} ${scan(body, [], true)}`)

  for (const t of ['tasks', 'tiers', 'tile_tasks', 'action_log', 'event_config']) {
    r = await get(`/rest/v1/${t}?select=*`)
    body = await r.text()
    let n = 0, json = true
    try { const j = JSON.parse(body); n = Array.isArray(j) ? j.length : 1 } catch { json = false }
    check(`rest: /${t} exposes nothing`, r.status !== 200 || (json && n === 0), `status ${r.status}`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { await main() } catch (e) { check('setup', false, e.message) }
  for (const { name, ok, detail } of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` [${detail}]` : ''}`)
  process.exit(results.some((x) => !x.ok) ? 1 : 0)
}
