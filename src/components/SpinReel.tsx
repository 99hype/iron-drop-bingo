import { useEffect, useState } from 'react'
import type { Tile } from '../lib/types'
import * as sfx from '../audio/sfx'

const GLYPHS = ['ᚠ', 'ᚢ', 'ᚦ', 'ᚨ', 'ᚱ', 'ᚲ', '???']
const HOLD_MS = 1500

export const reducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function SpinReel({ tile, big, onDone }: { tile: Tile; big: boolean; onDone: () => void }) {
  const [landed, setLanded] = useState(false)
  const [i, setI] = useState(0)

  useEffect(() => {
    const spin = (big ? 4000 : 2000) / (reducedMotion() ? 4 : 1)
    const tick = setInterval(() => setI(n => n + 1), 80)
    const land = setTimeout(() => {
      clearInterval(tick); setLanded(true)
      big ? sfx.fanfare() : sfx.chime()
    }, spin)
    const done = setTimeout(onDone, spin + HOLD_MS)
    return () => { clearInterval(tick); clearTimeout(land); clearTimeout(done) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per mount
  }, [])

  return (
    <div className={`reel ${big ? 'big' : ''} ${landed ? 'landed' : ''}`} style={{ borderColor: tile.accent }}>
      {landed ? <span className="reel-task">{tile.task}</span> : <span className="reel-glyph" aria-hidden="true">{GLYPHS[i % GLYPHS.length]}</span>}
    </div>
  )
}
