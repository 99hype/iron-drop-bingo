import { useEffect, useState } from 'react'

export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(i)
  }, [ms])
  return now
}

export default function StartCountdown({ startAt }: { startAt: string }) {
  const now = useNow()
  const left = Math.max(0, Math.floor((Date.parse(startAt) - now) / 1000))
  const d = Math.floor(left / 86400)
  const hms = [Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
  return (
    <div className="panel countdown">
      <div className="muted">The bash begins in</div>
      <div className="big">{d}d {hms}</div>
    </div>
  )
}
