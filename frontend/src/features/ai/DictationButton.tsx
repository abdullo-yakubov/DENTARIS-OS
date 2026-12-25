import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Select } from '@/components/ui/primitives'
import { playRecordingCue } from './cue'
import {
  availability, createLocalRecognition, DICTATION_LANGUAGES, dictationCode, dictationError, finalText, installLanguage, languageTag,
  onDeviceEngine, type Availability, type DictationCode, type DictationError, type Recognition,
} from './dictation'

/** Microphone button for a text field. `onText` receives finished phrases; the caller appends them to its form state. */
export function DictationButton({ onText }: { onText: (chunk: string) => void }) {
  const { t, i18n } = useTranslation()
  const [engine] = useState(() => (typeof window === 'undefined' ? null : onDeviceEngine(window)))
  const [language, setLanguage] = useState<DictationCode>(() => dictationCode(i18n.language))
  const [checked, setChecked] = useState<{ language: DictationCode; state: Availability } | null>(null)
  const [recording, setRecording] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [error, setError] = useState<DictationError | null>(null)
  const active = useRef<Recognition | null>(null)
  const deliver = useRef(onText)
  useEffect(() => { deliver.current = onText }, [onText])

  const state = checked?.language === language ? checked.state : null

  useEffect(() => {
    let current = true
    void availability(engine, languageTag(language)).then((s) => { if (current) setChecked({ language, state: s }) })
    return () => { current = false }
  }, [engine, language])

  const stop = useCallback(() => active.current?.stop(), [])

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) stop() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      const recognition = active.current
      if (!recognition) return
      // Unmounting: drop the handlers first so nothing is delivered to a form that is gone.
      active.current = null
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      recognition.abort()
      playRecordingCue('stop')
    }
  }, [stop])

  const start = () => {
    if (!engine || state !== 'available' || active.current) return
    setError(null)
    const recognition = createLocalRecognition(engine, languageTag(language))
    if (!recognition) { setChecked({ language, state: 'unsupported' }); return }
    recognition.onresult = (e) => { const text = finalText(e); if (text) deliver.current(text) }
    recognition.onerror = (e) => setError(dictationError(e.error))
    recognition.onend = () => { active.current = null; setRecording(false); playRecordingCue('stop') }
    try {
      recognition.start()
    } catch {
      setError('failed')
      return
    }
    active.current = recognition
    setRecording(true)
    playRecordingCue('start')
  }

  const install = async () => {
    if (!engine) return
    setInstalling(true)
    setError(null)
    const tag = languageTag(language)
    const installed = await installLanguage(engine, tag)
    setChecked({ language, state: await availability(engine, tag) })
    setInstalling(false)
    if (!installed) setError('language')
  }

  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant={recording ? 'danger' : 'secondary'} className="h-11" aria-pressed={recording}
          disabled={!recording && state !== 'available'} onClick={recording ? stop : start}>
          <MicIcon />{recording ? t('dictation.stop') : t('dictation.start')}
        </Button>
        {engine && (
          <Select aria-label={t('dictation.language')} className="h-11 w-auto" value={language} disabled={recording || installing}
            onChange={(e) => { setError(null); setLanguage(e.target.value as DictationCode) }}>
            {DICTATION_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </Select>
        )}
        {state === 'downloadable' && <Button type="button" variant="ghost" className="h-11" loading={installing} onClick={() => void install()}>{t('dictation.install')}</Button>}
        {recording && (
          <span role="status" className="flex items-center gap-2 text-sm font-medium text-danger">
            <span aria-hidden className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" />{t('dictation.recording')}
          </span>
        )}
      </div>
      {state && state !== 'available' && <p className="text-xs text-muted">{t(`dictation.why.${state}`)}</p>}
      {error && <p role="alert" className="text-xs text-danger">{t(`dictation.errors.${error}`)}</p>}
    </div>
  )
}

const MicIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
)
