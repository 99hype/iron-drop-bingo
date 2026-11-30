// Synthesized only (oscillators + noise); every call is a safe no-op when off or unsupported.
const KEY = 'idb-sound'
let ctx: AudioContext | null = null

export const enabled = (): boolean => {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

function audio(): AudioContext | null {
  if (!ctx) {
    const AC = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext
    if (!AC) return null
    try { ctx = new AC() } catch { return null }
  }
  void ctx.resume?.()
  return ctx
}

export function setEnabled(b: boolean) {
  try { localStorage.setItem(KEY, b ? '1' : '0') } catch { /* storage blocked */ }
  if (b) audio() // created inside the user's click gesture
}

function tone(c: AudioContext, freq: number, at: number, dur: number, type: OscillatorType = 'triangle', vol = 0.2) {
  const o = c.createOscillator(), g = c.createGain()
  o.type = type; o.frequency.value = freq
  g.gain.setValueAtTime(vol, c.currentTime + at)
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + at + dur)
  o.connect(g).connect(c.destination)
  o.start(c.currentTime + at); o.stop(c.currentTime + at + dur)
}

function play(fn: (c: AudioContext) => void) {
  if (!enabled()) return
  const c = audio()
  if (!c) return
  try { fn(c) } catch { /* audio failure must never break the UI */ }
}

export function drumroll(ms: number) {
  play(c => {
    const len = Math.max(1, Math.floor(c.sampleRate * ms / 1000))
    const buf = c.createBuffer(1, len, c.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (0.3 + 0.7 * Math.abs(Math.sin(i / 600)))
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 500
    g.gain.setValueAtTime(0.05, c.currentTime)
    g.gain.linearRampToValueAtTime(0.4, c.currentTime + ms / 1000)
    src.connect(f).connect(g).connect(c.destination)
    src.start()
  })
}

export const chime = () => play(c => { tone(c, 880, 0, 0.5); tone(c, 1320, 0.12, 0.7) })

export const fanfare = () => play(c => {
  ;[523, 659, 784, 1047].forEach((f, i) => tone(c, f, i * 0.15, 0.4, 'square', 0.12))
  ;[523, 659, 784, 1047].forEach(f => tone(c, f, 0.7, 1.1, 'square', 0.1))
})
