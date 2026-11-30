import type { Team, Tile } from '../lib/types'
import { GRID, bounds, cellAt } from '../lib/board'
import TileCell from './TileCell'

type Props = { tiles: Tile[]; team: Team; size: 'mini' | 'full'; onTileClick?: (t: Tile) => void }

export default function Board({ tiles, team, size, onTileClick }: Props) {
  const b = bounds(tiles)
  const cols = b.maxC - b.minC + 1
  const rows = b.maxR - b.minR + 1
  // Shift so the lowest coord lands on grid line 1.
  const shifted = tiles.map((t) => ({ ...t, r: t.r - b.minR, c: t.c - b.minC }))
  const fog: { r: number; c: number }[] = []
  for (let r = 0; r < GRID; r++)
    for (let c = 0; c < GRID; c++) if (!cellAt(tiles, r, c)) fog.push({ r, c })
  return (
    <div
      className={`board ${size}`}
      style={{
        gridTemplateColumns: `repeat(${cols}, 1fr)`,
        gridTemplateRows: `repeat(${rows}, 1fr)`,
        aspectRatio: `${cols} / ${rows}`,
        borderColor: team.color,
        boxShadow: `0 0 0 2px #1b150d, 0 0 14px ${team.color}66`,
      }}
    >
      {shifted.map((t) => (
        <TileCell key={t.id} tile={t} size={size} onClick={onTileClick && (() => onTileClick(tiles.find((o) => o.id === t.id)!))} />
      ))}
      {fog.map(({ r, c }) => (
        <div key={`f${r},${c}`} className="cell fog" style={{ gridRow: r - b.minR + 1, gridColumn: c - b.minC + 1 }}>
          {r === 3 && c === 3 ? '?' : null}
        </div>
      ))}
    </div>
  )
}
