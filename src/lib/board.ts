import type { Team, Tile } from './types'

export const GRID = 7

export function bounds(tiles: Tile[]) {
  const rs = tiles.map((t) => t.r)
  const cs = tiles.map((t) => t.c)
  return {
    minR: Math.min(0, ...rs),
    maxR: Math.max(GRID - 1, ...rs),
    minC: Math.min(0, ...cs),
    maxC: Math.max(GRID - 1, ...cs),
  }
}

export function cellAt(tiles: Tile[], r: number, c: number): Tile | undefined {
  return tiles.find((t) => t.r === r && t.c === c)
}

export function score(tiles: Tile[], teamId: string): number {
  return tiles.reduce((s, t) => (t.team_id === teamId && t.completed_at ? s + t.points : s), 0)
}

export function feed(tiles: Tile[], teams: Team[], limit = 20): { team: Team; tile: Tile }[] {
  const out: { team: Team; tile: Tile }[] = []
  for (const tile of tiles) {
    const team = teams.find((x) => x.id === tile.team_id)
    if (tile.completed_at && team) out.push({ team, tile })
  }
  return out
    .sort((a, b) => Date.parse(b.tile.completed_at!) - Date.parse(a.tile.completed_at!))
    .slice(0, limit)
}
