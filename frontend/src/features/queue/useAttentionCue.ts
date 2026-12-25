import { useCallback, useEffect, useRef, useState } from 'react'
import { createSynth, readSound, writeSound } from '@/lib/sound'

/**
 * A gentle sound when one of the counters grows (new booking request, new arrival). Muted until the person turns it on; the
 * choice is kept on this device. `undefined` means "not loaded yet": the first known value is only the starting point.
 */
export function useAttentionCue(...counts: (number | undefined)[]) {
  const [synth] = useState(createSynth)
  const [enabled, setEnabledState] = useState(() => readSound('attention', false))
  const previous = useRef<(number | undefined)[]>([])

  // after a reload the choice is remembered, but the browser needs one gesture before it plays anything
  useEffect(() => {
    if (!enabled) return
    const unlock = () => synth.unlock()
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [enabled, synth])

  const signature = counts.map((c) => c ?? '').join(',')
  useEffect(() => {
    const next = signature.split(',').map((v) => (v === '' ? undefined : Number(v)))
    const grew = next.some((v, i) => {
      const before = previous.current[i]
      return v !== undefined && before !== undefined && v > before
    })
    previous.current = next.map((v, i) => v ?? previous.current[i])
    if (grew && enabled) synth.cue('attention')
  }, [signature, enabled, synth])

  useEffect(() => () => synth.dispose(), [synth])

  const setEnabled = useCallback((on: boolean) => {
    writeSound('attention', on)
    setEnabledState(on)
    if (on) {
      synth.unlock()
      synth.cue('attention')
    }
  }, [synth])

  return { enabled, setEnabled }
}
