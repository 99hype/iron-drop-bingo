import type { Tile } from '../lib/types'

type Props = { tile: Tile; size: 'mini' | 'full'; onClick?: (t: Tile) => void }

export default function TileCell({ tile, size, onClick }: Props) {
  const cls = `cell ${tile.completed_at ? 'done' : ''} ${tile.fx ? 'fx' : ''}`
  const style = {
    background: tile.fill,
    color: tile.accent,
    borderColor: tile.accent,
    gridRow: tile.r + 1,
    gridColumn: tile.c + 1,
  }
  const body = size === 'full' ? <span className="lbl">{tile.label}</span> : null
  const mark = tile.completed_at ? <i className="tick">✓</i> : null
  return onClick ? (
    <button type="button" data-cell className={cls} style={style} onClick={() => onClick(tile)} title={tile.label}>
      {body}{mark}
    </button>
  ) : (
    <div data-cell className={cls} style={style} title={tile.label}>{body}{mark}</div>
  )
}
