# Iron Drop Bingo Bash Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public, live-updating 7x7 team bingo site for the Iron Drop OSRS clan with server-side spins, hidden bonus tiles, and a password-gated host panel.

**Architecture:** Vite + React SPA on Vercel reads public tables from Supabase and subscribes to Realtime. All game logic (spins, unlocks, undo, reroll, team admin) lives in `SECURITY DEFINER` Postgres functions callable only by the host's Supabase Auth account. Secret data (task pools, tier table, tile→task map, log, config) lives in a `private` schema the API never exposes.

**Tech Stack:** Node 26, Vite, React 18, TypeScript, react-router-dom, @supabase/supabase-js v2, Supabase CLI (`npx supabase`, devDependency), Vitest, @testing-library/react, `pg` (DB tests), @fontsource/pixelify-sans.

**Spec:** `docs/superpowers/specs/2026-11-29-iron-drop-bingo-design.md`

## Global Constraints

- Event: `2026-12-09 00:00 UTC` → `2026-12-22 23:59 UTC`. Live + test-run on staging by 2026-12-06.
- Max 4 teams. Board 7x7, coords `(r,c)` 0–6, center `(3,3)`.
- Tiers (private table only): 0 Center 1pt, 1 Easy 2pt, 2 Medium 3pt, 3 Elite 4pt, 4 Master 5pt. Tier = `greatest(abs(r-3), abs(c-3))` inside the grid; out-of-grid = 4.
- Forbidden in the shipped bundle and in anything anon can read before a reveal: `master`, `corner`, `reveal`, `tier` (case-insensitive), any task text, a 5th point value, `private.` names. Public column/function names stay neutral.
- No source maps in production builds. No service-role key or DB password in the frontend or repo (`.env*` gitignored).
- Original art/sound only; no Jagex assets. Sound off by default, localStorage key `idb-sound`.
- No Docker on this machine: DB tests run against the **staging** Supabase project, each test inside a transaction that rolls back.
- $0: Supabase free (2 projects: staging, production), Vercel Hobby, private GitHub repo.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Two host clicks on the same tile** (double-click, or two co-hosts): second call fails cleanly, no duplicate tiles or log rows. → Task 3 test `complete twice rejects second`.
2. **Final task list too short for a tier** (fewer than Easy 8 / Medium 16 / Elite 24 / Master 8): loader refuses it; if a pool still runs dry, the whole completion rolls back with a host-readable error. → Task 3 test `pool exhausted rolls back`, Task 12 test `rejects short tier`.
3. **Viewer tab asleep / offline, then wakes:** board resyncs; stale events do not replay a backlog of banners. → Task 7 test `drops stale events`.
4. **Host session expired mid-event:** action shows "Session expired — log in again", never a silent no-op. → Task 10 test `expired session prompts login`.
5. **Hostile or odd input:** `javascript:` proof URLs, HTML/emoji in names, overlong names. Proof must be `^https?://`; team name ≤ 32 chars, RSN 1–12 chars; React escaping only (no `dangerouslySetInnerHTML`). → Task 3 test `rejects non-http proof`, Task 4 test `validates lengths`.

---

### Task 0: Accounts and environments (with human partner)

**Files:**
- Create: `.gitignore`, `.env.example`, `supabase/config.toml` (via `npx supabase init`)

- [ ] **Step 1:** Human partner runs `! npx supabase login`. Then list orgs/projects: `npx supabase projects list`. If the free 2-project limit is taken, stop and ask.
- [ ] **Step 2:** Create projects `iron-drop-staging` and `iron-drop-prod` (`npx supabase projects create <name> --org-id <id> --db-password <generated 32-char> --region us-east-1`). Store DB passwords only in local `.env.staging` / `.env.prod` (gitignored). Tell the human partner where they are.
- [ ] **Step 3:** In both projects: Auth → disable sign-ups (`[auth] enable_signup = false` in `supabase/config.toml`, then `npx supabase config push --project-ref <ref>`).
- [ ] **Step 4:** Create private GitHub repo: `"/c/Program Files/GitHub CLI/gh.exe" repo create iron-drop-bingo --private --source . --push`.
- [ ] **Step 5:** `.env.example` lists `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_HOST_EMAIL`, `STAGING_DB_URL`. Verify: `git check-ignore .env.staging` prints the path.
- [ ] **Step 6:** Commit `chore: supabase + env scaffolding`.

### Task 1: App scaffold

**Files:**
- Create: Vite React-TS project at repo root, `vercel.json`, `vitest.config.ts`, `src/lib/supabase.ts`, `src/lib/types.ts`, `src/lib/types.test.ts`

**Interfaces:**
- Produces `supabase` client (anon key from `import.meta.env`), and types:
```ts
export type Team = { id: string; name: string; color: string; sort: number };
export type Player = { id: string; team_id: string; rsn: string; is_captain: boolean };
export type Tile = { id: string; team_id: string; r: number; c: number; label: string;
  fill: string; accent: string; points: number; fx: boolean; task: string;
  unlocked_at: string; completed_at: string | null; proof_url: string | null };
export type EventTimes = { start_at: string; end_at: string };
```

- [ ] **Step 1:** `npm create vite@latest . -- --template react-ts`; add deps listed in Tech Stack. `vite.config.ts`: `build.sourcemap: false`. `vercel.json`: rewrite `/(.*)` → `/index.html`.
- [ ] **Step 2:** Write `types.test.ts`: `expect(import.meta.env.VITE_SUPABASE_URL).toBeDefined()` under a test env file `.env.test` (dummy values).
- [ ] **Step 3:** Run `npx vitest run` → PASS. Run `npm run build` → succeeds, `ls dist/assets/*.map` finds nothing.
- [ ] **Step 4:** Commit `feat: scaffold vite react app`.

### Task 2: Schema, RLS, grants, placeholder seed

**Files:**
- Create: `supabase/migrations/20261129000001_schema.sql`, `supabase/seed/placeholder_tasks.sql`, `tests/db/helpers.ts`, `tests/db/access.test.ts`

**Interfaces:**
- Public tables: `teams(id uuid pk, name text, color text, sort int)`, `players(id uuid pk, team_id uuid fk cascade, rsn text, is_captain bool)`, `tiles(` columns exactly as `Tile` type `, unique(team_id,r,c))`.
- Private: `private.event_config(id int pk check(id=1), start_at, end_at, center_task text, host_user_id uuid)`, `private.tiers(tier smallint pk, label, points, fill, accent, fx bool)` seeded with the 5 tiers (tier 4 `fx=true`), `private.tasks(id bigserial, tier smallint fk, text text)`, `private.tile_tasks(tile_id uuid pk fk tiles cascade, task_id bigint fk)`, `private.action_log(id bigserial, at timestamptz default now(), action text, team_id uuid, tile_id uuid, detail jsonb)`.
- `private.assert_host()` raises `'not allowed'` unless `auth.uid() = host_user_id`.
- `tests/db/helpers.ts`:
```ts
withTx(fn: (c: pg.Client) => Promise<void>): Promise<void> // BEGIN … ROLLBACK
asAnon(c): Promise<void>  // set local role anon
asHost(c): Promise<void>  // set local role authenticated + request.jwt.claims sub = host id
setEvent(c, startOffsetHours: number, endOffsetHours: number): Promise<void> // relative to now()
```

- [ ] **Step 1: Write failing tests** in `access.test.ts`:
  - `anon reads teams and players` → no error.
  - `anon sees only tiles with unlocked_at <= now()` → insert one past + one future tile as postgres; anon count = 1.
  - `anon cannot read private tables` → `select from private.tasks` errors (permission denied).
  - `anon cannot insert/update/delete public tables` → each errors or affects 0 rows.
  - `anon cannot execute host_ functions` → `select host_complete_tile(gen_random_uuid())` errors with permission denied.
- [ ] **Step 2:** `npx vitest run tests/db/access.test.ts` → FAIL (tables missing).
- [ ] **Step 3:** Write migration: tables, RLS on all public tables (select policies: teams/players `true`, tiles `unlocked_at <= now()`), `revoke all` on public tables from `anon, authenticated` then `grant select`; `revoke all on schema private from anon, authenticated`; `alter default privileges ... revoke execute on functions from public`. Seed placeholders: 1 config row (spec times, center task "Placeholder center task"), Easy 12 / Medium 24 / Elite 36 / Master 12 texts like `Easy placeholder #1`.
- [ ] **Step 4:** `npx supabase db push --db-url "$STAGING_DB_URL"` and run seed with `psql`-free `node scripts/run-sql.mjs supabase/seed/placeholder_tasks.sql` (tiny `pg` runner, create it). Tests → PASS.
- [ ] **Step 5:** Commit `feat(db): schema, rls, placeholder seed`.

### Task 3: Game functions

**Files:**
- Create: `supabase/migrations/20261129000002_game.sql`, `tests/db/game.test.ts`, `tests/db/fixtures.ts`

**Interfaces:**
- Consumes Task 2 tables/helpers.
- Produces (public schema, `security definer`, `set search_path = ''`, execute granted to `authenticated` only):
  - `host_complete_tile(p_tile uuid, p_proof text default null) returns void`
  - `host_undo_tile(p_tile uuid) returns void`
  - `host_reroll_tile(p_tile uuid) returns void`
- `event_times() returns table(start_at timestamptz, end_at timestamptz)` — granted to `anon`.
- Private helpers: `private.unlock_tile(p_team uuid, p_r int, p_c int) returns void` (tier from coords, random unused task of that tier for the team, inserts tile + tile_tasks, `unlocked_at = now()`, raises `'task pool empty'` if none); `private.reachable(p_team uuid) returns setof uuid` (recursive CTE from completed center over completed orthogonally adjacent tiles).
- `tests/db/fixtures.ts`: `makeTeam(c): Promise<string>` inserts team + center tile (unlocked 1h ago, center task); `tileAt(c, team, r, c): Promise<Tile | null>`.

**Rules the functions implement:**
- Complete: requires host, `start_at <= now() < end_at`, tile visible and not completed (row locked `for update`; already completed → raise `'already completed'`). Proof null or `~ '^https?://'`. Sets `completed_at`, `proof_url`; unlocks every orthogonal neighbor not yet present that is inside 0–6, **or** any neighbor when the completed tile is one of `(0,0) (0,6) (6,0) (6,6)`. Logs `complete`.
- Undo: requires host; tile completed. Clear completion; if any completed tile is not in `private.reachable(team)` → raise `'undo blocked: undo outer tiles first'` (transaction rolls back). Then delete non-center, non-completed tiles with no completed orthogonal neighbor. Allowed after `end_at`. Logs `undo`.
- Reroll: requires host; tile unlocked, not completed, not center; new random unused task of same tier (excluding current); raise `'task pool empty'` if none. Allowed after `end_at`. Logs `reroll`.

- [ ] **Step 1: Write failing tests** (all in `withTx`, `asHost`, `setEvent(c,-1,+24)`):
  - `completing center unlocks 4 Easy tiles` → tiles at (2,3),(4,3),(3,2),(3,4) exist, `points=2`, distinct tasks.
  - `ring is chebyshev` → unlocking (1,1) via chain gives `points=3`; (0,2) gives `points=4`.
  - `no duplicate tasks within a team` → complete a chain unlocking ≥ 12 tiles; `count(distinct task_id) = count(*)` in tile_tasks for team.
  - `edge tile does not unlock outside grid` → completing (0,3) creates no tile with `r=-1`.
  - `corner unlocks two hidden tiles` → completing (0,0) creates (-1,0) and (0,-1) with `points=5, fx=true`.
  - `hidden tile completion unlocks nothing` → completing (-1,0) adds 0 tiles.
  - `complete twice rejects second` → second call raises `already completed`; tile count unchanged; log has 1 `complete`.
  - `rejects before start and after end` → `setEvent(c,+1,+2)` raises; `setEvent(c,-2,-1)` raises.
  - `rejects non-http proof` → `'javascript:alert(1)'` raises; `'https://discord.com/x'` ok.
  - `undo removes orphaned unlocked tiles` → complete center, undo center → only center remains, uncompleted.
  - `undo keeps tile still reachable` → complete center,(2,3),(3,2); undo (2,3) → (1,3) and (2,4) removed, (2,2) present (still next to completed (3,2)).
  - `undo blocked when it disconnects completed tiles` → complete center,(2,3),(1,3); undo (2,3) raises `undo blocked`.
  - `undo allowed after end` → `setEvent(c,-48,-1)` then undo succeeds.
  - `reroll changes task, keeps tier` → task differs, points same.
  - `reroll rejects completed and center tiles`.
  - `pool exhausted rolls back` → delete all but 3 Easy tasks; completing center raises `task pool empty`; center still uncompleted, 0 new tiles.
  - `anon sees unlocked tasks only through tiles` → anon `select * from tiles` returns no column named `task_id`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement migration.
- [ ] **Step 4:** `npx supabase db push --db-url "$STAGING_DB_URL"`; tests → PASS.
- [ ] **Step 5:** Commit `feat(db): spin, complete, undo, reroll`.

### Task 4: Host admin functions

**Files:**
- Create: `supabase/migrations/20261129000003_admin.sql`, `tests/db/admin.test.ts`

**Interfaces** (host-only, same function conventions as Task 3):
- `host_save_team(p_id uuid, p_name text, p_color text) returns uuid` — `p_id null` creates (before `start_at` only, max 4, also inserts center tile with `unlocked_at = start_at`, task = `center_task`, tier 0 row values); else renames/recolors (any time).
- `host_delete_team(p_id uuid) returns void` — before `start_at` only.
- `host_save_roster(p_team uuid, p_players jsonb) returns void` — replaces roster; jsonb array `[{rsn text, is_captain bool}]`.
- `host_get_config() returns jsonb` `{start_at, end_at, center_task}`; `host_set_config(p_start timestamptz, p_end timestamptz, p_center_task text) returns void` — also updates every center tile's `unlocked_at`/`task` while no tile is completed.
- `host_get_log(p_limit int default 200) returns setof private.action_log` → expose as `returns table(at timestamptz, action text, team_name text, task text)`.
- All log `team_*`/`roster`/`config` actions.

- [ ] **Step 1: Write failing tests:**
  - `creates team with hidden-until-start center` → `setEvent(c,+24,+48)`, create → anon sees 0 tiles for it; postgres sees center with `unlocked_at = start_at`.
  - `fifth team rejected` → raises `'max 4 teams'`.
  - `create and delete locked after start` → `setEvent(c,-1,+24)` both raise; rename still works.
  - `roster replace` → save 3 players then 2 → 2 rows, captain flag kept.
  - `validates lengths` → team name 33 chars raises; RSN `''` and 13 chars raise; `'<b>x</b>'` stored verbatim.
  - `set_config moves center tiles` → new start → center `unlocked_at` updated, `task` updated.
  - `log readable by host only` → anon call errors; host gets rows newest first.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** push + PASS.
- [ ] **Step 5:** Commit `feat(db): host admin functions`.

### Task 5: Realtime publication and host account

**Files:**
- Create: `supabase/migrations/20261129000004_realtime.sql`, `tests/realtime.test.ts`, `docs/OPERATIONS.md`

- [ ] **Step 1: Write failing test** `tests/realtime.test.ts` (runs against staging, commits real rows, cleans up in `afterAll`): anon supabase-js subscribes to `postgres_changes` on `tiles`; via `pg` as postgres insert a test team + a tile with past `unlocked_at` and one with future `unlocked_at`; expect exactly the past tile's INSERT within 5 s. Delete test team.
- [ ] **Step 2:** Run → FAIL (table not in publication).
- [ ] **Step 3:** Migration: `alter publication supabase_realtime add table public.tiles, public.teams, public.players`.
- [ ] **Step 4:** push + PASS.
- [ ] **Step 5:** `OPERATIONS.md`: create host user in each project (Dashboard → Auth → Add user, email = `VITE_HOST_EMAIL`, 24+ char random password the human partner keeps), then `update private.event_config set host_user_id = (select id from auth.users where email = '…')` via `scripts/run-sql.mjs`. Also: how to push migrations to prod, load final tasks (Task 12), unpause a paused project.
- [ ] **Step 6:** Commit `feat(db): realtime publication, ops doc`.

### Task 6: Pure board logic

**Files:**
- Create: `src/lib/board.ts`, `src/lib/board.test.ts`

**Interfaces:**
```ts
export const GRID = 7;
export function bounds(tiles: Tile[]): { minR: number; maxR: number; minC: number; maxC: number } // always covers 0..6, expands to tile coords
export function cellAt(tiles: Tile[], r: number, c: number): Tile | undefined
export function score(tiles: Tile[], teamId: string): number // sum points where completed_at
export function feed(tiles: Tile[], teams: Team[], limit = 20): { team: Team; tile: Tile }[] // completed, newest first
```

- [ ] **Step 1: Tests:** `bounds of plain board is 0..6`; `bounds expands to -1 and 7`; `score sums only completed`; `feed newest first and limited`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: board logic`.

### Task 7: Live data store

**Files:**
- Create: `src/state/store.ts`, `src/state/store.test.ts`, `src/state/useEventData.ts`

**Interfaces:**
```ts
export type Seq =
  | { kind: 'complete'; teamId: string; tile: Tile; unlocked: Tile[]; at: number }
  | { kind: 'reroll'; tile: Tile; at: number };
export type State = { teams: Team[]; players: Player[]; tiles: Tile[]; times: EventTimes | null; queue: Seq[] };
export function applyTileChange(s: State, ev: { eventType: 'INSERT'|'UPDATE'|'DELETE'; new?: Tile; old?: { id: string } }, now: number): State
export function useEventData(): State & { shift(): void } // fetch all, subscribe, fallback poll, refetch at start_at
```
- `applyTileChange` rules: UPDATE with `completed_at` null→set ⇒ push `complete` seq; INSERT for a team whose latest queued `complete` is < 4000 ms old ⇒ append to its `unlocked`; any other INSERT ⇒ push `{ kind: 'reroll', tile }` (reel only); UPDATE with task change and `completed_at` null ⇒ `reroll`; DELETE removes tile, no seq. Queue entries older than 10 s are dropped when read.
- `useEventData`: initial fetch of teams, players, tiles, `rpc('event_times')`; one channel for the three tables; on `CHANNEL_ERROR`/`TIMED_OUT`/`CLOSED` start 30 s polling refetch; refetch on `visibilitychange` to visible and at `start_at`.

- [ ] **Step 1: Tests:** `completion queues complete seq`; `insert after completion joins unlocked`; `task change queues reroll`; `delete removes tile without seq`; `drops stale events` (seq with `at` 11 s old not returned).
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: live data store`.

### Task 8: Theme, board UI, public pages

**Files:**
- Create: `src/styles/osrs.css`, `src/components/{Board,TileCell,Leaderboard,Feed,Roster,StartCountdown}.tsx`, `src/pages/{Dashboard,TeamPage}.tsx`, `src/App.tsx` (routes `/`, `/team/:id`, `/host`), `src/components/Board.test.tsx`

**Interfaces:**
- `<Board tiles={Tile[]} team={Team} size="mini"|"full" onTileClick?={(t: Tile) => void} />` — CSS grid sized from `bounds()`; fog cells for empty in-grid coords; nothing rendered for empty out-of-grid coords. Tile colors from `tile.fill`/`tile.accent` inline styles only.
- Dashboard layout per spec (leaderboard bar, 2x2 mini boards linking to team page, feed column). Team page: full board, tile detail panel (task, label, points, completed time, proof link with `rel="noopener noreferrer" target="_blank"`), roster with ⭐ for captain. Before `start_at`: mystery center + `<StartCountdown />`. After `end_at`: "Event over — final standings" banner.
- Theme: stone/parchment CSS gradients, gold text, `@fontsource/pixelify-sans`.

- [ ] **Step 1: Tests:** `renders 49 cells for plain board`; `grows to 9 columns when a tile at c=-1 and c=7 exists`; `no empty cells outside grid`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS + `npm run dev` visual check with staging data.
- [ ] **Step 5:** Commit `feat: public dashboard and team pages`.

### Task 9: Completion sequence and sound

**Files:**
- Create: `src/components/{Sequence,SpinReel,SoundToggle}.tsx`, `src/audio/sfx.ts`, `src/components/SpinReel.test.tsx`

**Interfaces:**
- `sfx`: `enabled(): boolean`, `setEnabled(b: boolean)` (localStorage `idb-sound`), `drumroll(ms: number)`, `chime()`, `fanfare()` — Web Audio oscillators/noise only.
- `<SpinReel tile={Tile} big={boolean} onDone={() => void} />` — scrolls rune glyphs (`ᚠ ᚢ ᚦ ᚨ ᚱ ᚲ ???`) ~2 s (big: ~4 s), then shows `tile.task`.
- `<Sequence seq={Seq} teamName={string} onDone />` — `complete`: banner "⚔️ Team {name} completed {task}!", 3-2-1 with drumroll, then reels for `unlocked` (big if `tile.fx`, fanfare), chime. `reroll`: reel only.
- Mounted on Dashboard and TeamPage, consuming `queue` via `shift()`.

- [ ] **Step 1: Tests:** `reel never shows task text before done` (fake timers: at 1 s, `queryByText(task)` is null; after end, present); `big reel lasts longer`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS + manual check on staging (complete a tile from host panel or SQL, watch two browsers).
- [ ] **Step 5:** Commit `feat: live completion sequence and sound`.

### Task 10: Host panel

**Files:**
- Create: `src/pages/host/{HostPage,HostLogin,HostBoard,TeamEditor,EventSettings,ActionLog}.tsx`, `src/pages/host/hostApi.ts`, `src/pages/host/hostApi.test.ts`

**Interfaces:**
- `hostApi.ts`: `login(password: string)` (uses `VITE_HOST_EMAIL`), `logout()`, and typed wrappers for every `host_*` RPC. All wrappers return `{ ok: true } | { ok: false; message: string; expired: boolean }`; JWT/401 errors map to `expired: true`, message `"Session expired — log in again"`.
- HostBoard: pick team → full board; tile actions Complete (confirm dialog "Mark *{task}* complete for *{team}*?", optional proof URL), Undo, Reroll. Errors shown inline.
- TeamEditor (create/delete disabled after start), roster editor (RSN, captain checkbox), EventSettings, ActionLog.
- `HostLogin`: password field only.

- [ ] **Step 1: Tests** (mock supabase client): `maps rpc error to message`; `expired session prompts login` (401 → `expired: true`, HostPage renders login).
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS + manual run on staging.
- [ ] **Step 5:** Commit `feat: host panel`.

### Task 11: Leak check and staging deploy

**Files:**
- Create: `scripts/leak-check.mjs`, add `"leak-check"` npm script

- [ ] **Step 1:** Write `leak-check.mjs`:
  - Bundle: scan every file in `dist/`; fail on `/master|corner|reveal|tier/i`, on any `.map` file, and on any task text from `supabase/seed/placeholder_tasks.sql` (and final task CSV if present).
  - API as anon (`VITE_SUPABASE_URL`, anon key): `GET /rest/v1/` body has none of the forbidden words or `private`; `GET /rest/v1/tiles?select=*` returns only rows with `unlocked_at <= now`; `POST /rest/v1/rpc/host_complete_tile` → 401/403/404; GraphQL introspection (`/graphql/v1`) has none of the forbidden words.
- [ ] **Step 2:** `npm run build && npm run leak-check` against staging → PASS (fix any hit by renaming, not by allowlisting).
- [ ] **Step 3:** Human partner connects repo in Vercel (Hobby). `staging` branch → Preview env vars (staging keys); `main` → Production env vars (prod keys). Push `staging`; open preview URL; verify load + live update across two browsers.
- [ ] **Step 4:** Commit `chore: leak check`.
- [ ] **Step 5:** Hand off for the ~12-06 test run on staging (host + 1–2 co-hosts) with a checklist in `OPERATIONS.md`: master reveal, undo, reroll, shifted start countdown, end freeze.

### Task 12: Final tasks and production (blocked on spreadsheet)

**Files:**
- Create: `scripts/load-tasks.mjs`, `scripts/load-tasks.test.ts`

**Interfaces:** `node scripts/load-tasks.mjs <file.csv> --db-url <url>`; CSV columns `tier,task` with tier in `Easy|Medium|Elite|Master`; plus the center task via `host_set_config` or a `center` row.

- [ ] **Step 1: Tests:** `parses tiers`; `rejects short tier` (Easy < 8, Medium < 16, Elite < 24, Master < 8 → exits non-zero naming the tier); `rejects duplicates within a tier`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement (replaces `private.tasks` in one transaction; refuses if any non-center tile exists). **Step 4:** PASS.
- [ ] **Step 5:** Push all migrations to prod, set host user + config, create teams, load final tasks into **prod only**, run `leak-check` against prod (with final CSV), merge to `main`, point human partner's domain at Vercel.
- [ ] **Step 6:** Commit `feat: final task loader`.
