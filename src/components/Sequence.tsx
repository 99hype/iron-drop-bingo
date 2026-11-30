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

  useEffect(() => { if (step !== 'reels') return; left.current = unlocked.length; if (!left.current) onDone() }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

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
// The playing seq is held locally so queue changes can't unmount it mid-play.
export function SequenceHost({ data, teamId }: { data: ReturnType<typeof useEventData>; teamId?: string }) {
  const { queue, teams, shift } = data
  const [playing, setPlaying] = useState<{ at: number; key: number; seq: Seq } | null>(null)
  const counter = useRef(0)
  const headRef = useRef<Seq | undefined>(undefined)
  const head = queue[0]
  headRef.current = head
  const owner = (s: Seq) => (s.kind === 'complete' ? s.teamId : s.tile.team_id)
  const foreign = !!head && !!teamId && owner(head) !== teamId
  useEffect(() => {
    if (playing || !head) return
    if (foreign) shift()
    else setPlaying({ at: head.at, key: ++counter.current, seq: head })
  }, [playing, head, foreign, shift])
  // Unlocked tiles can arrive just after the completion starts; follow the live entry.
  const live = playing && (queue.find(q => q.at === playing.at && q.kind === playing.seq.kind) ?? playing.seq)
  const done = () => {
    // The queue may have been cleared (tab woke up); only shift our own entry.
    if (headRef.current?.at === playing?.at) shift()
    setPlaying(null)
  }
  return (
    <>
      <SoundToggle />
      {playing && live && (
        <Sequence key={playing.key} seq={live} teamName={teams.find(t => t.id === owner(live))?.name ?? ''} onDone={done} />
      )}
    </>
  )
}
