// Guard: nothing shipped or anon-readable may reveal task lists or hidden tiles.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FORBIDDEN = /\b(master|corner|reveal|tier)s?\b/i
const PRIVATE = /\bprivate\b/i // API bodies only: the bundle legitimately contains the word via libraries
const SEED = 'supabase/seed/placeholder_tasks.sql'

// Pure: returns human-readable hits for one text blob.
export function scan(text, tasks = [], api = false) {
  const hits = []
  const m = text.match(FORBIDDEN) ?? (api ? text.match(PRIVATE) : null)
  if (m) hits.push(`forbidden word "${m[0]}"`)
  for (const t of tasks) if (text.includes(t)) hits.push(`task text "${t}"`)
  return hits
}

function seedTasks() {
  const sql = readFileSync(SEED, 'utf8')
  const out = []
  const center = sql.match(/center_task\)\s*values\s*\([^)]*?,\s*'([^']*)'\s*\)/i)
  if (center) out.push(center[1])
  // generated rows: values (tier, 'Label', count), ... + "label || ' placeholder #' || n"
  const suffix = sql.match(/t\.label\s*\|\|\s*'([^']*)'\s*\|\|\s*n/)?.[1]
  if (suffix !== undefined)
    for (const [, label, cnt] of sql.matchAll(/\(\d+,\s*'([^']*)',\s*(\d+)\)/g))
      for (let n = 1; n <= +cnt; n++) out.push(`${label}${suffix}${n}`)
  return out
}

function csvTasks(file) {
  return readFileSync(file, 'utf8').split(/\r?\n/).slice(1).map((l) => l.replace(/^[^,]*,/, '').replace(/^"|"$/g, '').trim()).filter(Boolean)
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
  const csv = arg('--tasks')
  const tasks = [...seedTasks(), ...(csv ? csvTasks(csv) : [])]
  if (!tasks.length) throw new Error('no task texts parsed; refusing to run a toothless check')

  // Bundle
  const files = walk('dist')
  const maps = files.filter((f) => f.endsWith('.map'))
  check('bundle: no source maps', !maps.length, maps.join(', '))
  const bad = files.flatMap((f) => scan(readFileSync(f, 'utf8'), tasks).map((h) => `${f}: ${h}`))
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
    let n = 0
    try { const j = JSON.parse(body); n = Array.isArray(j) ? j.length : 0 } catch { /* non-JSON */ }
    check(`rest: /${t} exposes nothing`, !(r.status === 200 && n > 0), `status ${r.status}`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { await main() } catch (e) { check('setup', false, e.message) }
  for (const { name, ok, detail } of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` [${detail}]` : ''}`)
  process.exit(results.some((x) => !x.ok) ? 1 : 0)
}
