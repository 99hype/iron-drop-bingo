import { useEffect, useRef, useState } from 'react'
import type { Seq } from '../state/store'
import type { useEventData } from '../state/useEventData'
import SpinReel, { reducedMotion } from './SpinReel'
import SoundToggle from './SoundToggle'
import * as sfx from '../audio/sfx'

const BANNER_MS = 2500

export default function Sequence({ seq, teamName, onDone }: { seq: Seq; teamName: string; onDone: () => void }) {
  const complete = seq.kind === 'complete'
  const unlocked = complete ? seq.unlocked : [seq.tile]
  const unit = reducedMotion() ? 250 : 1000
  const [step, setStep] = useState<'banner' | number | 'reels'>(complete ? 'banner' : 'reels')
  const left = useRef(unlocked.length)

  useEffect(() => {
    if (!complete) return
    const t: ReturnType<typeof setTimeout>[] = []
    const bannerMs = reducedMotion() ? 800 : BANNER_MS
    t.push(setTimeout(() => { sfx.drumroll(unit * 3); setStep(3) }, bannerMs))
    t.push(setTimeout(() => setStep(2), bannerMs + unit))
    t.push(setTimeout(() => setStep(1), bannerMs + unit * 2))
    t.push(setTimeout(() => setStep('reels'), bannerMs + unit * 3))
    return () => t.forEach(clearTimeout)
  }, [complete, unit])

  useEffect(() => { if (step === 'reels' && unlocked.length === 0) onDone() }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  const reelDone = () => { if (--left.current === 0) onDone() }

  return (
    <div className="seq-overlay" role="status">
      {complete && step === 'banner' && <div className="panel banner seq-banner">⚔️ Team {teamName} completed {seq.tile.task}!</div>}
      {typeof step === 'number' && <div className="seq-count" key={step}>{step}</div>}
      {step === 'reels' && (
        <div className="reels">
          {unlocked.map(t => <SpinReel key={t.id} tile={t} big={t.fx} onDone={reelDone} />)}
        </div>
      )}
    </div>
  )
}

// Plays the head of the shared queue; with teamId, discards other teams' entries.
export function SequenceHost({ data, teamId }: { data: ReturnType<typeof useEventData>; teamId?: string }) {
  const { queue, teams, shift } = data
  const head = queue[0]
  const foreign = !!head && !!teamId && (head.kind === 'complete' ? head.teamId : head.tile.team_id) !== teamId
  useEffect(() => { if (foreign) shift() }, [foreign, head, shift])
  const tid = head ? (head.kind === 'complete' ? head.teamId : head.tile.team_id) : ''
  return (
    <>
      <SoundToggle />
      {head && !foreign && (
        <Sequence key={head.at} seq={head} teamName={teams.find(t => t.id === tid)?.name ?? ''} onDone={shift} />
      )}
    </>
  )
}
