// Reads captions aloud with the voices of the device. A text is never read by a voice of another language.
import { useEffect, useState } from 'react'

export function pickVoice<T extends { lang: string; localService?: boolean }>(language: string, voices: readonly T[]): T | null {
  const code = language.slice(0, 2).toLowerCase()
  const matching = voices.filter((v) => v.lang.toLowerCase().split(/[-_]/)[0] === code)
  return matching.find((v) => v.localService) ?? matching[0] ?? null
}

const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null)

export function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => synth()?.getVoices() ?? [])
  useEffect(() => {
    const speech = synth()
    if (!speech) return
    const update = () => setVoices(speech.getVoices())
    update()
    speech.addEventListener('voiceschanged', update)
    return () => speech.removeEventListener('voiceschanged', update)
  }, [])
  return voices
}

export function useVoice(language: string): SpeechSynthesisVoice | null {
  return pickVoice(language, useVoices())
}

/**
 * Voice for a spoken queue call. Unlike captions, a Tajik call may be read by a Russian voice when the device has no Tajik
 * one; the returned `language` says which language the text must then be in.
 */
export function pickCallVoice<T extends { lang: string; localService?: boolean }>(language: string, voices: readonly T[]): { voice: T; language: string } | null {
  const own = pickVoice(language, voices)
  if (own) return { voice: own, language: language.slice(0, 2).toLowerCase() }
  if (!language.toLowerCase().startsWith('tg')) return null
  const russian = pickVoice('ru', voices)
  return russian ? { voice: russian, language: 'ru' } : null
}

export function speak(text: string, voice: SpeechSynthesisVoice, rate: number) {
  const speech = synth()
  if (!speech) return
  speech.cancel()
  // sentence by sentence: some browsers cut a long utterance off
  for (const sentence of text.match(/[^.!?]+[.!?]*/g) ?? [text]) {
    const u = new SpeechSynthesisUtterance(sentence.trim())
    u.voice = voice; u.lang = voice.lang; u.rate = rate
    speech.speak(u)
  }
}
export const silence = () => synth()?.cancel()
export const isSpeaking = () => !!synth()?.speaking

/** Speaks one phrase and resolves when it ends. Does not cancel what is already playing. */
export function speakAndWait(text: string, voice: SpeechSynthesisVoice, rate: number, volume = 1): Promise<void> {
  const speech = synth()
  if (!speech || volume <= 0) return Promise.resolve()
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice; u.lang = voice.lang; u.rate = rate; u.volume = Math.min(1, volume)
    // some browsers never fire `end`; the queue must not stall because of it
    const timer = setTimeout(done, 4000 + text.length * 150)
    function done() { clearTimeout(timer); resolve() }
    u.onend = done; u.onerror = done
    speech.speak(u)
  })
}
