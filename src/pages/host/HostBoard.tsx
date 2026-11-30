import { useState } from 'react'
import Board from '../../components/Board'
import type { Team, Tile } from '../../lib/types'
import type { RunChange } from './HostPage'
import { completeTile, rerollTile, undoTile } from './hostApi'

export default function HostBoard({ team, tiles, runChange }: { team: Team; tiles: Tile[]; runChange: RunChange }) {
  const [selectedId, setSelectedId] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [proof, setProof] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const tile = tiles.find(item => item.id === selectedId)

  async function act(action: 'complete' | 'undo' | 'reroll') {
    if (!tile || pending) return
    setPending(true)
    setError('')
    const result = await runChange(() => {
      if (action === 'complete') return completeTile(tile.id, proof || null)
      return action === 'undo' ? undoTile(tile.id) : rerollTile(tile.id)
    })
    setPending(false)
    if (result.ok) setConfirming(false)
    else setError(result.message)
  }

  function closeConfirmation() {
    setConfirming(false)
    setError('')
  }

  const proofUrl = tile?.proof_url && /^https?:\/\//i.test(tile.proof_url) ? tile.proof_url : null

  return (
    <section className="panel host-board">
      <h2>{team.name} board</h2>
      <Board team={team} tiles={tiles} size="full" onTileClick={item => {
        if (pending) return
        setSelectedId(item.id)
        setError('')
      }} />
      {tile && (
        <div className="detail host-form">
          <h3>{tile.label}</h3>
          <p>{tile.task}</p>
          <p>{tile.completed_at ? 'Completed' : 'Not completed'}</p>
          {proofUrl && <a href={proofUrl} target="_blank" rel="noopener noreferrer">View proof</a>}
          <div className="host-actions">
            <button type="button" disabled={pending || Boolean(tile.completed_at)} onClick={() => {
              setProof('')
              setError('')
              setConfirming(true)
            }}>Complete</button>
            <button type="button" disabled={pending || !tile.completed_at} onClick={() => void act('undo')}>Undo</button>
            <button type="button" disabled={pending || Boolean(tile.completed_at) || (tile.r === 3 && tile.c === 3)}
              onClick={() => void act('reroll')}>Reroll</button>
          </div>
          {error && !confirming && <p role="alert">{error}</p>}
          {confirming && (
            <dialog className="panel host-dialog" aria-labelledby="complete-prompt" ref={node => {
              if (node && !node.open) node.showModal()
            }} onCancel={event => {
              event.preventDefault()
              if (!pending) closeConfirmation()
            }}>
              <form className="host-form" onSubmit={event => {
                event.preventDefault()
                void act('complete')
              }}>
                <h2 id="complete-prompt">Mark {tile.task} complete for {team.name}?</h2>
                <label>
                  Proof URL (optional)
                  <input type="text" inputMode="url" value={proof} disabled={pending}
                    onChange={event => setProof(event.target.value)} />
                </label>
                {error && <p role="alert">{error}</p>}
                <div className="host-actions">
                  <button disabled={pending}>{pending ? 'Saving…' : 'Mark complete'}</button>
                  <button type="button" disabled={pending} onClick={closeConfirmation}>Cancel</button>
                </div>
              </form>
            </dialog>
          )}
        </div>
      )}
    </section>
  )
}
