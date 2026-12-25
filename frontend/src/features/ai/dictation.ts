/**
 * Speech to text strictly on the device. The browser's default recognition may send audio to a cloud service, so
 * recognition starts only when the engine offers on-device processing and confirms it. There is no fallback.
 */
export const DICTATION_LANGUAGES = [{ code: 'ru', tag: 'ru-RU', label: 'Русский' }, { code: 'tg', tag: 'tg-TJ', label: 'Тоҷикӣ' }, { code: 'en', tag: 'en-US', label: 'English' }] as const

export type DictationCode = (typeof DICTATION_LANGUAGES)[number]['code']

export const languageTag = (code: DictationCode) => DICTATION_LANGUAGES.find((l) => l.code === code)!.tag

export const dictationCode = (uiLanguage: string): DictationCode =>
  DICTATION_LANGUAGES.find((l) => uiLanguage.startsWith(l.code))?.code ?? 'ru'

export interface RecognitionResults { readonly length: number; [index: number]: { isFinal: boolean; [alternative: number]: { transcript: string } } }

export interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  processLocally: boolean
  onresult: ((e: { resultIndex: number; results: RecognitionResults }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

interface LanguageOptions { langs: string[]; processLocally: true; quality: 'dictation' }

export interface RecognitionClass {
  new (): Recognition
  available: (options: LanguageOptions) => Promise<string>
  install?: (options: LanguageOptions) => Promise<boolean>
}

export type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'unsupported'

const options = (tag: string): LanguageOptions => ({ langs: [tag], processLocally: true, quality: 'dictation' })

/** The engine, only if it can be asked about on-device support and told to process locally. */
export function onDeviceEngine(scope: object): RecognitionClass | null {
  const w = scope as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }
  const engine = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as Partial<RecognitionClass> | undefined
  if (!engine || typeof engine.available !== 'function') return null
  // An engine without the property would silently ignore the assignment and could use a server.
  const prototype = (engine as { prototype?: object }).prototype
  return prototype && 'processLocally' in prototype ? (engine as RecognitionClass) : null
}

export async function availability(engine: RecognitionClass | null, tag: string): Promise<Availability> {
  if (!engine) return 'unsupported'
  try {
    const answer = await engine.available(options(tag))
    return answer === 'available' || answer === 'downloadable' || answer === 'downloading' ? answer : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

export async function installLanguage(engine: RecognitionClass, tag: string): Promise<boolean> {
  try {
    return (await engine.install?.(options(tag))) === true
  } catch {
    return false
  }
}

/** A recogniser locked to local processing, or null when the engine does not keep the setting. */
export function createLocalRecognition(engine: RecognitionClass, tag: string): Recognition | null {
  const recognition = new engine()
  recognition.processLocally = true
  if (recognition.processLocally !== true) return null
  recognition.lang = tag
  recognition.continuous = true
  recognition.interimResults = false
  return recognition
}

/** The newly finished phrases of one result event. */
export function finalText(e: { resultIndex: number; results: RecognitionResults }): string {
  const parts: string[] = []
  for (let i = e.resultIndex; i < e.results.length; i++) {
    const result = e.results[i]
    if (result?.isFinal) parts.push(result[0]?.transcript.trim() ?? '')
  }
  return parts.filter(Boolean).join(' ')
}

export const appendDictation = (current: string, chunk: string) =>
  !chunk ? current : !current || /\s$/.test(current) ? current + chunk : `${current} ${chunk}`

export type DictationError = 'microphone' | 'silence' | 'language' | 'failed'

export function dictationError(code: string): DictationError | null {
  if (code === 'aborted') return null
  if (code === 'not-allowed' || code === 'audio-capture') return 'microphone'
  if (code === 'no-speech') return 'silence'
  if (code === 'language-not-supported' || code === 'service-not-allowed') return 'language'
  return 'failed'
}
