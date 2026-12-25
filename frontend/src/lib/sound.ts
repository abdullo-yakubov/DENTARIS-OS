// Small sounds made with Web Audio: no audio files. A context is only created from a user gesture (`unlock`).

export type SoundScope = 'learn' | 'viewer' | 'queue' | 'attention'
const key = (scope: SoundScope) => `dentalis.sound.${scope}`

export function readSound(scope: SoundScope, fallback: boolean): boolean {
  try { const v = localStorage.getItem(key(scope)); return v === null ? fallback : v === 'on' } catch { return fallback }
}
export function writeSound(scope: SoundScope, on: boolean) {
  try { localStorage.setItem(key(scope), on ? 'on' : 'off') } catch { /* private mode: the choice lasts for this visit */ }
}

export function readVolume(scope: SoundScope, fallback: number): number {
  try {
    const v = Number.parseFloat(localStorage.getItem(`${key(scope)}.volume`) ?? '')
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback
  } catch { return fallback }
}
export function writeVolume(scope: SoundScope, volume: number) {
  try { localStorage.setItem(`${key(scope)}.volume`, String(volume)) } catch { /* private mode: the choice lasts for this visit */ }
}

export type Cue = 'stage' | 'select' | 'view' | 'call' | 'attention'
const CUES: Record<Cue, { notes: number[]; gap: number; length: number; level: number }> = {
  stage: { notes: [523.25, 783.99], gap: 0.11, length: 0.6, level: 0.06 },
  select: { notes: [880], gap: 0, length: 0.16, level: 0.045 },
  view: { notes: [392, 493.88], gap: 0.05, length: 0.22, level: 0.035 },
  call: { notes: [880, 659.25], gap: 0.36, length: 0.9, level: 0.3 },
  attention: { notes: [587.33, 880], gap: 0.12, length: 0.45, level: 0.05 },
}

/** How long a cue sounds, so that speech can start after it. */
export function cueMillis(name: Cue): number {
  const { notes, gap, length } = CUES[name]
  return Math.round((gap * (notes.length - 1) + length) * 1000)
}

export interface Synth {
  /** Call from a click or key press; browsers keep audio silent otherwise. */
  unlock: () => void
  /** `volume` is 0..1 and scales the level of the cue. */
  cue: (name: Cue, volume?: number) => void
  /** True once the browser lets this context play. */
  ready: () => boolean
  ambient: (on: boolean) => void
  dispose: () => void
}

export function createSynth(): Synth {
  let context: AudioContext | null = null
  let bed: { gain: GainNode; sources: OscillatorNode[] } | null = null

  const stopBed = () => {
    if (!bed || !context) return
    const { gain, sources } = bed, end = context.currentTime + 0.4
    bed = null
    gain.gain.cancelScheduledValues(context.currentTime)
    gain.gain.setTargetAtTime(0, context.currentTime, 0.1)
    sources.forEach((s) => s.stop(end))
  }

  return {
    unlock() {
      if (typeof AudioContext === 'undefined') return
      context ??= new AudioContext()
      if (context.state === 'suspended') void context.resume()
    },
    ready: () => context?.state === 'running',
    cue(name, volume = 1) {
      if (!context || volume <= 0) return
      const { notes, gap, length, level } = CUES[name], now = context.currentTime
      notes.forEach((frequency, i) => {
        const oscillator = context!.createOscillator(), gain = context!.createGain(), start = now + i * gap
        oscillator.type = 'sine'; oscillator.frequency.value = frequency
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * volume), start + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
        oscillator.connect(gain).connect(context!.destination)
        oscillator.start(start); oscillator.stop(start + length + 0.05)
      })
    },
    ambient(on) {
      if (!on) { stopBed(); return }
      if (!context || bed) return
      const gain = context.createGain(), filter = context.createBiquadFilter()
      filter.type = 'lowpass'; filter.frequency.value = 600
      gain.gain.setValueAtTime(0, context.currentTime)
      gain.gain.setTargetAtTime(0.018, context.currentTime, 0.8)
      filter.connect(gain).connect(context.destination)
      // a quiet open chord; the slight detune makes it breathe
      const sources = [130.81, 196.3, 261.2].map((frequency) => {
        const o = context!.createOscillator()
        o.type = 'triangle'; o.frequency.value = frequency
        o.connect(filter); o.start()
        return o
      })
      bed = { gain, sources }
    },
    dispose() {
      stopBed()
      void context?.close()
      context = null
    },
  }
}
