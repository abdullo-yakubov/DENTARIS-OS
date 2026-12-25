// The patient animation with its player. It makes no API calls, so it works on the public page too.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, Pause, Play, RotateCcw, Volume2, VolumeOff } from '@/components/icons'
import { reducedMotion } from '@/components/charts3d/stage'
import { Button, Card } from '@/components/ui/primitives'
import { loadTeeth } from '@/features/clinical/teeth3d/asset'
import { isSpeaking, silence, speak, useVoice } from '@/lib/narration'
import { createSynth, readSound, writeSound } from '@/lib/sound'
import { cn } from '@/lib/utils'
import { restTime, stageAt, STAGES, stageStart, TOTAL, visualsAt } from './stages'
import { ToothScene } from './toothScene'

const SPEEDS = [0.75, 1, 1.25, 1.5]
const TIPS = ['tip1', 'tip2', 'tip3', 'tip4'] as const
/** The longest the picture waits for the voice to finish a stage, seconds. */
const PATIENCE = 30
type Status = 'loading' | 'ready' | 'failed' | 'lost'

export function EducationPlayer() {
  const { t, i18n } = useTranslation()
  const voice = useVoice(i18n.language)
  const [calm] = useState(reducedMotion)
  const [status, setStatus] = useState<Status>('loading')
  const [attempt, setAttempt] = useState(0)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [sound, setSound] = useState(() => readSound('learn', true))
  const [full, setFull] = useState(false)
  const [synth] = useState(createSynth)
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<ToothScene | null>(null)
  const clock = useRef(0)
  const at = useRef(0)
  const drag = useRef<{ x: number; y: number } | null>(null)

  const { index } = stageAt(time), id = STAGES[index]!.id
  const text = (key: string) => t(`education.stages.${id}.${key}`)
  const narration = (i: number) => {
    const k = `education.stages.${STAGES[i]!.id}`
    const tips = STAGES[i]!.id === 'prevention' ? TIPS.map((x) => t(`education.tips.${x}`)) : []
    return [t(`${k}.title`), t(`${k}.see`), ...tips, t(`${k}.ifNothing`)].map((s) => (/[.!?]$/.test(s) ? s : `${s}.`)).join(' ')
  }

  const draw = useCallback(() => scene.current?.set(visualsAt(at.current), clock.current), [])
  const moveTo = useCallback((value: number) => { at.current = value; setTime(value); draw() }, [draw])

  useEffect(() => {
    let dead = false
    loadTeeth()
      .then((asset) => {
        if (dead || !host.current) return
        scene.current = new ToothScene(host.current, asset, visualsAt(at.current), (lost) => setStatus(lost ? 'lost' : 'ready'))
        setStatus('ready')
      })
      .catch((e: unknown) => { console.error(e); if (!dead) setStatus('failed') })
    return () => { dead = true; scene.current?.dispose(); scene.current = null }
  }, [attempt])

  useEffect(() => () => { silence(); synth.dispose() }, [synth])

  // the clock of the film
  useEffect(() => {
    if (!playing) return
    let frame = 0, last = performance.now(), shown = last, waited = 0
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now; clock.current += dt
      const here = stageAt(at.current).index, end = stageStart(here) + STAGES[here]!.seconds
      let next = at.current + dt * speed
      // let the voice finish the stage before the next one begins
      if (next >= end && sound && voice && isSpeaking() && waited < PATIENCE) { waited += dt; next = end - 0.001 } else if (next >= end) waited = 0
      at.current = Math.min(TOTAL, next)
      draw()
      if (now - shown > 100 || at.current >= TOTAL || stageAt(at.current).index !== here) { shown = now; setTime(at.current) }
      if (at.current >= TOTAL) { setPlaying(false); return }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(frame); setTime(at.current) }
  }, [playing, speed, sound, voice, draw])

  useEffect(() => {
    synth.ambient(playing && sound)
    return () => synth.ambient(false)
  }, [playing, sound, synth])

  // narration while playing; `narration` changes with the language, which `voice` follows
  const caption = narration(index)
  useEffect(() => {
    if (!playing || !sound) return
    synth.cue('stage')
    if (voice) speak(caption, voice, speed)
    return silence
  }, [caption, playing, sound, voice, speed, synth])

  useEffect(() => {
    const hide = () => { if (document.hidden) { setPlaying(false); silence(); synth.ambient(false) } }
    const changed = () => setFull(document.fullscreenElement === root.current)
    document.addEventListener('visibilitychange', hide)
    document.addEventListener('fullscreenchange', changed)
    return () => { document.removeEventListener('visibilitychange', hide); document.removeEventListener('fullscreenchange', changed) }
  }, [synth])

  const toggle = () => {
    synth.unlock()
    if (!playing && at.current >= TOTAL) moveTo(0)
    setPlaying(!playing)
  }
  /** A chosen stage: played from its beginning, or shown as a finished picture while paused. */
  const go = (i: number) => {
    const k = Math.min(STAGES.length - 1, Math.max(0, i))
    synth.unlock()
    // the stage being played keeps its voice: its caption does not change, so nothing would start it again
    if (!playing || k !== index) silence()
    moveTo(playing ? stageStart(k) : restTime(k))
    if (!playing && sound) { synth.cue('stage'); if (voice) speak(narration(k), voice, speed) }
  }
  const restart = () => { synth.unlock(); if (!playing || index !== 0) silence(); moveTo(0); setPlaying(!calm) }
  const mute = () => {
    synth.unlock()
    if (sound) silence()
    setSound(!sound); writeSound('learn', !sound)
  }
  const fullscreen = () => { void (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen()) }

  const down = (e: PointerEvent<HTMLDivElement>) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId) }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    scene.current?.rotate((e.clientX - drag.current.x) * 0.01, (e.clientY - drag.current.y) * 0.006)
    drag.current = { x: e.clientX, y: e.clientY }
  }
  const up = () => { drag.current = null }
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const turn: Record<string, [number, number]> = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }
    const by = turn[e.key]
    if (by) { e.preventDefault(); scene.current?.rotate(...by) }
    if (e.key === ' ') { e.preventDefault(); toggle() }
  }

  const broken = status === 'failed' || status === 'lost'

  return (
    <div className="flex flex-col gap-4">
      <p role="note" className="rounded-card border border-warning/50 bg-warning/10 px-4 py-3 text-sm">
        <strong>{t('education.unvalidated')}</strong> {t('education.disclaimer')}
      </p>

      <div ref={root} className={cn('flex flex-col overflow-hidden rounded-card border border-line bg-surface', full && 'overflow-y-auto rounded-none')}>
        <div className={cn('dark relative bg-[radial-gradient(120%_90%_at_50%_30%,#16304f,#050c18)] text-fg', full ? 'min-h-[55vh] flex-1' : 'h-[46vh] min-h-72 sm:h-[30rem]')}>
          <div ref={host} tabIndex={0} role="application" aria-label={t('education.viewport', { stage: text('title') })}
            className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys} />
          {status === 'loading' && <p role="status" className="absolute inset-0 flex items-center justify-center text-sm text-muted">{t('education.loading')}</p>}
          {broken && (
            <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#050c18] p-6 text-center text-sm">
              <p>{t('education.noWebgl')}</p>
              <Button variant="secondary" size="sm" onClick={() => { scene.current?.dispose(); scene.current = null; setStatus('loading'); setAttempt((n) => n + 1) }}>{t('education.retry')}</Button>
            </div>
          )}
          <p className="pointer-events-none absolute left-3 top-3 rounded-full bg-[#071426]/80 px-3 py-1 text-xs">{t('education.stageOf', { current: index + 1, total: STAGES.length })}</p>
        </div>

        <div className="flex flex-col gap-3 p-3 sm:p-4">
          {/* captions double as subtitles */}
          <div aria-live="polite" className="flex min-h-40 flex-col gap-2">
            <h2 className="text-lg font-semibold">{text('title')}</h2>
            <p className="text-sm"><span className="font-medium">{t('education.youSee')}: </span>{text('see')}</p>
            {id === 'prevention' && <ul className="list-disc pl-5 text-sm">{TIPS.map((k) => <li key={k}>{t(`education.tips.${k}`)}</li>)}</ul>}
            <p className="text-sm"><span className="font-medium">{t(id === 'prevention' ? 'education.remember' : 'education.ifNothing')}: </span>{text('ifNothing')}</p>
          </div>

          <input type="range" min={0} max={TOTAL} step={0.5} value={time} aria-label={t('education.timeline')} aria-valuetext={text('title')}
            className="w-full accent-[var(--color-accent)]" onChange={(e) => moveTo(Number(e.target.value))} />
          <ol className="flex gap-0.5">
            {STAGES.map((s, i) => (
              <li key={s.id} style={{ flexGrow: s.seconds }} className="min-w-0 basis-0">
                <button type="button" onClick={() => go(i)} aria-current={i === index ? 'step' : undefined}
                  aria-label={`${i + 1}. ${t(`education.stages.${s.id}.title`)}`} title={t(`education.stages.${s.id}.title`)}
                  className={cn('flex h-9 w-full items-center justify-center rounded-md border text-xs tabular-nums', i === index ? 'border-accent bg-accent/15 font-bold underline' : 'border-line text-muted hover:bg-surface-2')}>
                  {i + 1}
                </button>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button variant="ghost" size="icon" onClick={restart} aria-label={t('education.restart')}><RotateCcw size={18} /></Button>
            <Button variant="secondary" size="icon" onClick={() => go(index - 1)} disabled={index === 0} aria-label={t('education.previous')}><ChevronLeft size={18} /></Button>
            <Button onClick={toggle} disabled={status !== 'ready'}>{playing ? <Pause size={18} /> : <Play size={18} />}{t(playing ? 'education.pause' : 'education.play')}</Button>
            <Button variant="secondary" size="icon" onClick={() => go(index + 1)} disabled={index === STAGES.length - 1} aria-label={t('education.next')}><ChevronRight size={18} /></Button>
            <label className="flex items-center gap-1 text-sm">
              <span className="sr-only">{t('education.speed')}</span>
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="h-9 rounded-lg border border-line bg-surface px-2 text-fg">
                {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
              </select>
            </label>
            <Button variant="ghost" size="icon" onClick={mute} aria-pressed={sound} aria-label={t('education.sound')} title={t('education.sound')}>
              {sound ? <Volume2 size={18} /> : <VolumeOff size={18} />}
            </Button>
            {document.fullscreenEnabled && (
              <Button variant="ghost" size="icon" onClick={fullscreen} aria-label={t(full ? 'education.exitFullscreen' : 'education.fullscreen')}>
                {full ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
              </Button>
            )}
          </div>
          {sound && !voice && <p className="text-center text-xs text-muted">{t('education.noVoice')}</p>}
          <p className="text-center text-xs text-muted">{t('education.hint')}</p>
        </div>
      </div>

      <Card>
        <details open={broken} className="p-4">
          <summary className="cursor-pointer font-medium">{t('education.transcript')}</summary>
          <ol className="mt-3 flex list-decimal flex-col gap-3 pl-5 text-sm">
            {STAGES.map((s, i) => <li key={s.id}>{narration(i)}</li>)}
          </ol>
        </details>
      </Card>

      <p className="text-xs text-muted">
        <a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noreferrer" className="underline">BodyParts3D, © The Database Center for Life Science, CC BY 4.0</a> {t('teeth3d.modified')}
      </p>
    </div>
  )
}
