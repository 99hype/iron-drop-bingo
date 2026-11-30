// @ts-expect-error plain .mjs without types
import { scan, scanSecrets, parseSeedTasks, parseCsvTasks } from './leak-check.mjs'

test('scan flags whole words, compounds and task text; allows only revealOrder', () => {
  expect(scan('a Master b')).toHaveLength(1)
  expect(scan('x corners y')).toHaveLength(1)
  for (const id of ['tier_id', 'tierPoints', 'master_task', 'pointsForTier', 'corner_x', 'TIER_MAX', 'revealed_at'.replace('ed', '')])
    expect(scan(`var ${id}=1`), id).toHaveLength(1)
  expect(scan('revealOrder frontier cornerstone')).toEqual([])
  expect(scan('revealOrders')).toHaveLength(1)
  expect(scan('hello Easy placeholder #3', ['Easy placeholder #3'])).toHaveLength(1)
  expect(scan('{"private":1}')).toEqual([])
  expect(scan('{"private":1}', [], true)).toHaveLength(1)
})

test('scanSecrets flags service keys and service_role JWTs', () => {
  const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`
  expect(scanSecrets('x service_role y')).toHaveLength(1)
  expect(scanSecrets('k=sb_secret_abcdef123456')).toHaveLength(1)
  expect(scanSecrets('e.startsWith(`sb_secret_`)')).toEqual([]) // supabase-js prefix check
  expect(scanSecrets(`k="${jwt('service_role')}"`).length).toBeGreaterThan(0)
  expect(scanSecrets(`k="${jwt('anon')}"`)).toEqual([])
})

test('seed parsing handles escapes, literals, csv; throws on unparsable insert', () => {
  const lit = "insert into private.tasks (tier, text) values (1, 'Kill Zulrah''s snake'), (2, 'B');"
  expect(parseSeedTasks(lit)).toEqual(["Kill Zulrah's snake", 'B'])
  const gen = "insert into private.tasks (tier, text) select t.label || ' x #' || n from (values (1, 'Easy', 2)) t(tier,label,cnt), generate_series(1,t.cnt) n;"
  expect(parseSeedTasks(gen)).toEqual(['Easy x #1', 'Easy x #2'])
  expect(() => parseSeedTasks('insert into private.tasks select 1;')).toThrow()
  expect(parseCsvTasks('tier,task\n1,"Say ""hi"", loudly"\n2,Plain')).toEqual(['Say "hi", loudly', 'Plain'])
})
