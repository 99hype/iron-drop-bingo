import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Team, Player, Tile, EventTimes } from '../lib/types'
import { applyTileChange, type State } from './store'

const empty: State = { teams: [], players: [], tiles: [], times: null, queue: [] }

export function useEventData(): State & { shift(): void; refresh(): Promise<void> } {
  const [s, setS] = useState<State>(empty)
  const refreshRef = useRef<(() => Promise<void>) | null>(null)

  useEffect(() => {
    let dead = false
    let poll: ReturnType<typeof setInterval> | undefined
    let startTimer: ReturnType<typeof setTimeout> | undefined
    let scheduledStart: string | undefined
    let latestFetch = 0

    // Wholesale replace; never queues animations. Keeps current queue.
    const refetch = async () => {
      const fetchId = ++latestFetch
      const [teams, players, tiles, times] = await Promise.all([
        supabase.from('teams').select('*').order('sort'),
        supabase.from('players').select('*'),
        supabase.from('tiles').select('*'),
        supabase.rpc('event_times'),
      ])
      if (dead || fetchId !== latestFetch || teams.error || players.error || tiles.error) return
      const row = (Array.isArray(times.data) ? times.data[0] : times.data) as EventTimes | null
      setS(p => ({
        ...p,
        teams: (teams.data ?? []) as Team[],
        players: (players.data ?? []) as Player[],
        tiles: (tiles.data ?? []) as Tile[],
        times: row ?? p.times,
      }))
      if (row && row.start_at !== scheduledStart) {
        clearTimeout(startTimer)
        scheduledStart = row.start_at
        const ms = new Date(row.start_at).getTime() - Date.now()
        if (ms > 0) startTimer = setTimeout(refetch, ms + 500)
      }
    }
    refreshRef.current = refetch
    const startPoll = () => { poll ??= setInterval(refetch, 30_000) }
    const stopPoll = () => { clearInterval(poll); poll = undefined }

    const ch = supabase
      .channel(`event-data-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tiles' }, p =>
        setS(x => applyTileChange(x, { eventType: p.eventType as 'INSERT' | 'UPDATE' | 'DELETE', new: p.new as Tile, old: p.old as { id: string } }, Date.now())))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'teams' }, () => void refetch())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players' }, () => void refetch())
      .subscribe(status => {
        if (status === 'SUBSCRIBED') { stopPoll(); void refetch() } // refetch closes the ~2s post-subscribe gap
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') startPoll()
      })

    // A tab that slept must not replay a backlog; refetch resyncs the board.
    let wasHidden = false
    const onVis = () => {
      if (document.visibilityState === 'hidden') wasHidden = true
      else {
        if (wasHidden) setS(p => ({ ...p, queue: [] }))
        wasHidden = false
        void refetch()
      }
    }
    document.addEventListener('visibilitychange', onVis)
    void refetch()

    return () => {
      dead = true
      refreshRef.current = null
      stopPoll()
      clearTimeout(startTimer)
      document.removeEventListener('visibilitychange', onVis)
      void supabase.removeChannel(ch)
    }
  }, [])

  const shift = useCallback(() => { setS(p => ({ ...p, queue: p.queue.slice(1) })) }, [])
  const refresh = useCallback(async () => { await refreshRef.current?.() }, [])
  return { ...s, shift, refresh }
}
