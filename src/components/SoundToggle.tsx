import { useState } from 'react'
import * as sfx from '../audio/sfx'

export default function SoundToggle() {
  const [on, setOn] = useState(sfx.enabled())
  return (
    <button type="button" className="sound-toggle" onClick={() => { sfx.setEnabled(!on); setOn(!on) }}>
      {on ? '🔇 Sound off' : '🔊 Enable sound'}
    </button>
  )
}
