# Iron Drop Year End Bingo Bash — Design

Date: 2026-11-29
Event: 2026-12-09 00:00 UTC → 2026-12-22 23:59 UTC
Target: live and test-run by 2026-12-06

## Intent

A public website for the Old School RuneScape clan Iron Drop's Year End Bingo Bash.
Up to 4 teams each get their own 7x7 bingo board. Teams start in the center and
expand outward; newly unlocked tiles "spin" to a random task whose difficulty grows
with distance from the center. Clanmates watch every board live on one dashboard,
and each team has its own detail page. Only the event host changes anything.

Why it matters: it is the clan's year-end event. The hype moment is the live spin:
when the host marks a tile, everyone watching sees a banner, a countdown, a drumroll
and the new tiles spin.

**The top requirement is secrecy.** Nobody may reverse-engineer the site to:
1. read the task lists,
2. discover that hidden "master" tiles exist,
3. learn the host password.

## Goals

- Up to 4 teams, each with its own 7x7 board, rosters (RSN + captain flag).
- Center tile is a fixed task, identical for all teams.
- Completing a tile unlocks its 4 orthogonal neighbors; tiles spin to a random task
  from their tier, server-side, once, and keep it.
- 8 hidden master tiles (2 per corner) revealed only when a team completes a corner.
- Live dashboard (all boards, leaderboard, recent-completions feed) and per-team page.
- Host-only control behind a password: complete, undo, reroll, manage teams/rosters.
- Live completion sequence with countdown and sound on every open page.
- $0 running cost.

## Non-goals

- Proof/screenshot uploads (proof stays in Discord; host may paste an optional link).
- Partial progress on count tasks (tiles are done / not done only).
- Tiebreak logic (clan decides manually).
- Hiscores links, OSRS Wiki item icons, team logins.
- An on-site task editor or CSV import (Claude loads the final task list; see Tasks).
- On-site editing of tier points.

## Anti-goals (failure even if it "works")

- Any task text that has not been revealed reaching a browser — in API responses,
  JS bundle, source maps, error messages, Realtime payloads, or the spin animation.
- Any hint that master tiles exist before a team reveals one: the word "master",
  a 5th tier, a 5th point value, reserved empty space around the board, table or
  function names visible to the public API.
- The host password (or any privileged key) in code, the repo, or the browser.
- A public board that disagrees between viewers (spin results must be stored, not
  computed client-side).

## Constraints

- Stack (decided): Vite + React single-page app on Vercel Hobby (free), Supabase free
  tier (Postgres, Auth, Realtime). No server of our own.
- Private GitHub repo (migrations describe master logic).
- Supabase access: not yet connected from this machine. Needs either the Supabase MCP
  connector or the project URL + keys provided via local `.env` (service-role key never
  in frontend or repo).
- Domain: the human partner registers it and points it at Vercel; until then the
  `*.vercel.app` URL works.
- Supabase free projects pause after 7 days idle; unpause manually if it happens pre-event.
- Original art and sound only: no Jagex assets.

## Approaches considered

- **A. Vite + React SPA talking directly to Supabase (chosen).** All game logic in
  Postgres functions callable only by the host; Row Level Security gates reads;
  Realtime pushes changes. Fewest moving parts, free.
- B. Next.js with server routes holding a service-role key. Rejected: adds a second
  place for secrets and logic; a leaked service key is total compromise; no gain since
  the database already enforces access.
- C. Plain HTML/JS. Rejected: the spin/countdown/live-board UI gets error-prone without
  components.

## Game rules

### Board geometry

- Coordinates `(row, col)`, 0–6, center `(3,3)`.
- Tier = Chebyshev distance from center:
  | Ring | Tiles | Tier label | Points |
  |------|-------|-----------|--------|
  | 0 | 1 (center) | Center | 1 |
  | 1 | 8 | Easy | 2 |
  | 2 | 16 | Medium | 3 |
  | 3 | 24 | Elite | 4 |
  | — | 8 (hidden) | Master | 5 |
- Corners: `(0,0) (0,6) (6,0) (6,6)`. Each corner's 2 master tiles sit just outside the
  board, one past each outer side of the corner:
  - `(0,0)` → `(-1,0)` and `(0,-1)`
  - `(0,6)` → `(-1,6)` and `(0,7)`
  - `(6,0)` → `(7,0)` and `(6,-1)`
  - `(6,6)` → `(7,6)` and `(6,7)`

### Unlocking and spinning

- At event start every team has only the center tile, showing the shared center task.
- When the host completes a tile, each orthogonal neighbor inside the 7x7 that is not
  yet unlocked becomes unlocked and spins.
- Completing a corner additionally unlocks its 2 master tiles. Masters unlock nothing.
- A spin picks uniformly at random, server-side, from that tier's pool, excluding
  tasks already on that team's board (no duplicates within a team). Different teams
  spin independently and may share tasks.
- Result is stored and never changes except by host reroll.
- All unlocked tiles stay workable; a team may work several at once.

### Scoring

- Team score = sum of points of completed tiles. Leaderboard sorts by score.
- No tiebreak.

### Time

- Before start: each board shows a mystery center tile and a countdown; the center
  task is not delivered to browsers until `start_at`.
- During: host actions allowed.
- After end: boards freeze. Completions are rejected after `end_at`.
  *Builder's call:* undo and reroll remain allowed after end so the host can fix a
  last-minute mistake.

## Host actions

All host actions run as Postgres functions that verify the caller is the host.

- **Complete tile** (optional proof URL). UI shows a confirm box naming team + task.
  Triggers unlocks/spins and the public completion sequence.
- **Undo completion.** Blocked while any other completed tile would lose its only
  completed orthogonal neighbor (for a master: its corner), so the host undoes
  outside-in and scores never drift. *(Builder's call.)* Otherwise clears completion, then removes any non-completed, non-center
  tile that no longer has a completed orthogonal neighbor (masters: whose corner is no
  longer completed). Tiles still reachable via another completed neighbor stay.
  *Builder's call:* a removed tile's task returns to the pool; if re-unlocked it spins
  fresh.
- **Reroll tile** (unlocked, not completed): new random task from the same tier,
  excluding the team's used tasks. Plays the reel animation, no banner/countdown.
- **Teams:** add/delete teams (max 4) before start only; rename, recolor, edit
  roster (RSN, captain flag) any time. Adding a team creates its center tile.
- **Action log:** every completion/undo/reroll/team edit with timestamp. Host-only.

## Security design

### Data visibility

- Public (anon) can read only: teams, players, and tiles that are unlocked and whose
  `unlocked_at <= now()`. A tile row carries what the UI needs to draw it:
  coordinates, tier label, tier color/style key, points, task text, completed_at,
  proof URL.
- Master tile rows **do not exist** until revealed. Tier labels, points, and styling
  come only from tile rows, so the client never learns that a 5th tier exists.
- Task pools, tier config, tile→task_id mapping, event config internals, and the
  action log live in a **schema not exposed by the Supabase API** (e.g. `private`).
  Task IDs never reach the browser (sequential IDs would reveal pool sizes).
- Host functions: `SECURITY DEFINER`, check the caller is the host account, and have
  EXECUTE revoked from `anon`/`public` so they don't appear in the anon OpenAPI schema.
  Function and table names visible to anyone must be neutral (no "master", "corner",
  "reveal").
- Error messages from functions must not include task text or hidden-tier details.

### Client bundle

- No task text, tier list, points table, or the strings "master"/"corner" in shipped JS.
- Board renderer draws a 7x7 fog grid plus whatever tiles the server sends, and sizes
  itself from tile coordinates. No reserved space outside 7x7.
- Production build ships without source maps.
- The spin reel scrolls rune symbols and "???" — never real task names — then lands
  on the real result.

### Host login

- One Supabase Auth account shared by host and co-hosts. Public sign-ups disabled.
- Login page shows a password field only; the host email is a build-time constant
  (knowing it is harmless). Password: 20+ random characters, set directly in Supabase,
  never in code or repo. Supabase Auth rate-limits attempts.
- The host check in SQL compares `auth.uid()` to the stored host user id.

### Realtime

- Clients subscribe to tile changes; Supabase Realtime applies the same RLS select
  policy, so unrevealed/hidden rows are never pushed.
- Center tiles inserted before start have a future `unlocked_at`; Realtime will not
  deliver them, so clients refetch when the start countdown hits zero.
- DELETE events (from undo) carry only the primary key.
- Expected peak viewers well under the free tier's ~200 concurrent Realtime
  connections. *(Builder's call, unconfirmed headcount.)* If the Realtime connection
  fails or is refused, the page falls back to refetching every 30 s so no board
  ever looks dead.

## Environments and test run

- Two Supabase projects (both free): **staging** and **production**, plus a matching
  Vercel preview URL for staging.
- Test run ~2026-12-06 on staging only, with placeholder tasks, by the host plus
  1–2 trusted co-hosts. Exercise everything, including a master reveal, undo, reroll,
  start countdown (with shifted event times), and end freeze.
- Production is never spun before 2026-12-09. Final tasks (spreadsheet due ~12-06)
  load into production only; staging never holds real tasks.
- Accounts needed before building: GitHub CLI login (`gh auth login`, private repo)
  and Supabase access (MCP connector, or URL + keys in local `.env`).

## Pages

### Dashboard `/`

```
[ LEADERBOARD: A 23 | B 19 | C 15 | D 12 ]   [ Feed      ]
[ Board A ] [ Board B ]                      [ • A: ...  ]
[ Board C ] [ Board D ]                      [ • C: ...  ]
```
- Mini boards with team name, color, points. Pre-start countdown. Feed of recent
  completions ("Team X completed Y · 2h ago").

### Team page `/team/:id`

- Large board; clicking a tile shows task, tier, points, completed time, proof link.
- Roster beside it: RSNs, captain ⭐.

### Host `/host`

- Password login, then: board picker with complete / undo / reroll per tile, team &
  roster management, event times + center task, action log.

## Completion sequence (public)

On every page showing that team's board:
1. Banner: "⚔️ Team <name> completed <task>!"
2. 3-2-1 countdown with drumroll.
3. Newly unlocked tiles spin (rune/??? reel) and land with a chime.
4. Master reveals: bigger version of the same (longer spin, louder fanfare,
   board visibly "breaking out" past the edge).

Multiple events arriving close together queue and play in order.

Sound: original sounds synthesized with Web Audio. Off by default; a "🔊 Enable sound"
toggle (browsers block autoplay) remembered per browser in localStorage.

## Look

OSRS-flavored: stone/parchment textures in CSS, gold text, an open-licensed
pixel/RuneScape-style fan font, per-team colors. No Jagex assets.

## Tasks

- Now: generated placeholder pools, at least Easy 12, Medium 24, Elite 36, Master 12
  (each ≥ tiles in that tier so no-duplicate spins never run dry), plus one center task.
- Later: the human partner supplies a spreadsheet of final tasks; Claude loads it via
  a seed script before 2026-12-09. Changing pools after spins have started is not
  supported.

## Left to the builder

- Exact schema, function names (neutral), migration layout, React structure, styling
  details, animation timing, Realtime channel design, event queueing.
- Test approach. Minimum: SQL tests for unlock/undo/reroll/master rules and the
  no-duplicate rule; an automated leak check that queries the API as anon and scans
  the production bundle for forbidden strings and task text.
