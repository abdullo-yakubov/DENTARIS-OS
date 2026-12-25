import { useEffect, useRef, useState } from 'react'
import { isLanguage } from '@/i18n'
import { pickCallVoice, silence, speakAndWait, useVoices } from '@/lib/narration'
import { createSynth, cueMillis, readSound, readVolume, writeSound, writeVolume } from '@/lib/sound'
import { createCallQueue } from './callQueue'
import { callPhrase } from './numberWords'
import type { PublicTicket } from './types'

interface Call { code: string; place: string | null }

/**
 * Chime and spoken call for every new or repeated call on the board. Browsers stay silent until a person clicks, so sound
 * becomes `active` only after `enable`.
 */
export function useCallAnnouncer(tickets: PublicTicket[] | undefined, languages: readonly string[], soundDefault: boolean) {
  const [synth] = useState(createSynth)
  const voices = useVoices()
  const [choice, setChoice] = useState<boolean | null>(null)
  const [unlocked, setUnlocked] = useState(false)
  const [volume, setVolumeState] = useState(() => readVolume('queue', 0.8))
  const wanted = choice ?? readSound('queue', soundDefault)
  const active = wanted && unlocked

  const latest = useRef({ active, volume, voices, languages })
  useEffect(() => { latest.current = { active, volume, voices, languages } })

  const [queue] = useState(() => createCallQueue(async (call: Call) => {
    if (!latest.current.active) return
    synth.cue('call', latest.current.volume)
    await new Promise((r) => setTimeout(r, cueMillis('call')))
    const spoken = new Set<string>()
    for (const language of latest.current.languages) {
      const { voices: available, volume: level, active: on } = latest.current
      const target = on ? pickCallVoice(language, available) : null
      // no voice for this language: the chime alone stands for it
      if (!target || !isLanguage(target.language) || spoken.has(target.language)) continue
      spoken.add(target.language)
      await speakAndWait(callPhrase(call.code, call.place, target.language), target.voice, 0.9, level)
    }
  }))

  const primed = useRef(false)
  useEffect(() => {
    if (!tickets) return
    const calls = tickets
      .filter((x) => x.calledAt && (x.state === 'Called' || x.state === 'InService'))
      .sort((a, b) => a.calledAt!.localeCompare(b.calledAt!))
    for (const x of calls) {
      const key = `${x.code}|${x.calledAt}`
      // what was called before the screen opened, or while it was muted, is not replayed
      if (!primed.current || !latest.current.active) queue.skip(key)
      else queue.add(key, { code: x.code, place: x.place })
    }
    primed.current = true
  }, [tickets, queue])

  useEffect(() => () => { queue.clear(); silence(); synth.dispose() }, [queue, synth])

  return {
    active,
    wanted,
    volume,
    enable() {
      synth.unlock()
      writeSound('queue', true)
      setChoice(true)
      setUnlocked(true)
    },
    disable() {
      writeSound('queue', false)
      setChoice(false)
      queue.clear()
      silence()
    },
    setVolume(value: number) {
      writeVolume('queue', value)
      setVolumeState(value)
    },
    test() {
      // a fresh key each time, so the test can be repeated
      queue.add(`test|${Date.now()}`, { code: 'A-07', place: '2' })
    },
  }
}
