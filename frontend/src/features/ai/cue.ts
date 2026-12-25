/** Two short tones that tell the person, without looking at the screen, that recording started or stopped. */
export function playRecordingCue(kind: 'start' | 'stop'): void {
  if (typeof AudioContext === 'undefined') return
  try {
    const context = new AudioContext()
    const [first, second] = kind === 'start' ? [660, 880] : [880, 660]
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const t = context.currentTime
    oscillator.frequency.setValueAtTime(first, t)
    oscillator.frequency.setValueAtTime(second, t + 0.08)
    gain.gain.setValueAtTime(0.08, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18)
    oscillator.connect(gain).connect(context.destination)
    oscillator.onended = () => { void context.close() }
    oscillator.start(t)
    oscillator.stop(t + 0.18)
  } catch { /* the sound is an extra cue; the visible indicator stays authoritative */ }
}
