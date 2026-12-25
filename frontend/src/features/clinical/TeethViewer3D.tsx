import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Maximize2, Minimize2, Minus, Pause, Play, Plus, ScanSearch, Volume2, VolumeOff } from '@/components/icons'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { reducedMotion } from '@/components/charts3d/stage'
import { ErrorState } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { createSynth, readSound, writeSound } from '@/lib/sound'
import type { ToothEntry } from '@/lib/types'
import { cn } from '@/lib/utils'
import { ROWS, type Dentition } from './Odontogram'
import { Marker } from './ToothMarker'
import { KIND_ORDER } from './toothMarks'
import { isLeft, isUpper, measure, naturalAxis, parseSurfaces, rightTwin, toothClass, type CutMeasures } from './teeth3d/anatomy'
import { loadTeeth, type TeethAsset } from './teeth3d/asset'
import { STOPS, stopAt, type Stop } from './teeth3d/hero'
import { ChartNumbers, ToothNumbers } from './teeth3d/hud/Numbers'
import { glass, Segments, Slider } from './teeth3d/hud/parts'
import { Timeline } from './teeth3d/hud/Timeline'
import type { GumMode } from './teeth3d/jaws'
import { Callouts } from './teeth3d/overlay'
import { activeAt, kindsByTooth, paintOf, toggleSurface } from './teeth3d/record'
import { Stage, VIEWS, type StageEvents, type View } from './teeth3d/scene'
import type { CutAxis } from './teeth3d/section'

type Dimension = 'form' | 'time' | 'depth' | 'numbers' | 'life'
const DIMENSIONS: { id: Dimension; mark: string }[] = [{ id: 'form', mark: '3D' }, { id: 'time', mark: '4D' }, { id: 'depth', mark: '5D' }, { id: 'numbers', mark: '6D' }, { id: 'life', mark: '7D' }]
const GUMS: GumMode[] = ['solid', 'glass', 'hidden'], AXES: CutAxis[] = ['along', 'across'], STAGES: Stop[] = ['whole', 'enamel', 'dentin', 'pulp']
const iconButton = 'flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#071426]/80 text-fg hover:bg-surface-2'
interface CutState { measures: CutMeasures; range: [number, number] }

/**
 * The tooth scanner: anatomical jaws, a tooth that opens down to the pulp, and the numbers behind both.
 * An addition to the 2D odontogram, which stays the accessible, authoritative view.
 */
export default function TeethViewer3D({ patientId, entries, selected, onSelect, dentition, surfaces, onSurfaces }: {
  patientId: string; entries: ToothEntry[]; selected: number | null; onSelect: (n: number) => void; dentition: Dentition
  surfaces: string; onSurfaces?: ((text: string) => void) | undefined
}) {
  const { t, i18n } = useTranslation()
  const [calm] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), rail = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null), dock = useRef<HTMLDivElement>(null)
  const labels = useRef(new Map<number, HTMLButtonElement>()), tip = useRef<HTMLDivElement>(null), slider = useRef<HTMLInputElement>(null)
  const callouts = useRef<Callouts | null>(null), events = useRef<StageEvents | null>(null)

  const [asset, setAsset] = useState<TeethAsset | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [stage, setStage] = useState<Stage | null>(null)
  const [lost, setLost] = useState(false)
  const [full, setFull] = useState(false)

  const [on, setOn] = useState<Record<Dimension, boolean>>({ form: true, time: false, depth: false, numbers: true, life: !calm })
  const [view, setView] = useState<View>('front')
  const [sound, setSound] = useState(() => readSound('viewer', false))
  const [synth] = useState(createSynth)
  const heard = useRef({ selected, view })
  const [gums, setGums] = useState<GumMode>('solid')
  const [gape, setGape] = useState(0.12)
  const [opened, setOpened] = useState(false)
  const [stop, setStop] = useState<Stop>('whole')
  const [playing, setPlaying] = useState(false)
  const [axis, setAxis] = useState<CutAxis>('along')
  const [shift, setShift] = useState(0)
  const [cut, setCut] = useState<CutState | null>(null)
  const [at, setAt] = useState<number | null>(null)

  const { upper, lower } = ROWS[dentition], teeth = useMemo(() => [...upper, ...lower], [upper, lower])
  if (opened && selected === null) setOpened(false)
  const inside = opened && selected !== null, model = selected === null ? undefined : asset?.teeth.get(rightTwin(selected))

  // The full journal is asked for only when the timeline is on: reading history is an audited event of its own.
  const history = useQuery({ queryKey: ['chart', patientId, true], queryFn: () => get<ToothEntry[]>(`/api/patients/${patientId}/chart?includeResolved=true`), enabled: on.time })
  const journal = on.time ? history.data : undefined
  const active = activeAt(journal ?? entries, journal ? at : null), key = active.map((e) => e.id).join()
  // the timeline moves many times a second, the set of entries changes rarely
  const paints = useMemo(() => paintOf(active, selected === null ? undefined : { tooth: selected, surfaces: parseSurfaces(surfaces) }), [key, selected, surfaces])
  const kinds = useMemo(() => kindsByTooth(active), [key])

  const number = useMemo(() => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1, minimumFractionDigits: 1 }), [i18n.language])
  const mm = (v: number) => `${number.format(v)} ${t('teeth3d.mm')}`
  const nameOf = (fdi: number) => `${fdi} · ${t(`teeth3d.classes.${toothClass(fdi)}`)}`

  const enter = (fdi: number) => { if (fdi !== selected) onSelect(fdi); setOpened(true) }
  const leave = () => setOpened(false)
  const go = (s: Stop) => stage?.setOpen(STOPS[s])

  useEffect(() => {
    let live = true
    loadTeeth().then((a) => { if (live) setAsset(a) }, () => { if (live) setFailed(true) })
    return () => { live = false }
  }, [attempt])

  // The stage calls these from its frame loop; it always gets the ones of the last render.
  useEffect(() => {
    events.current = {
      onPick: (fdi, surface, focused) => { if (!focused) { if (fdi === selected) enter(fdi); else onSelect(fdi) } else if (surface && onSurfaces) onSurfaces(toggleSurface(surfaces, surface)) },
      onHover: () => {},
      onOpen: (open, play) => { if (slider.current) slider.current.value = String(open); setStop(stopAt(open)); setPlaying(play) },
      onCut: (measures, range) => setCut({ measures, range }),
      onProbe: (probe, x, y) => {
        const e = tip.current
        if (!e) return
        e.style.opacity = probe && on.numbers ? '1' : '0'
        if (!probe) return
        e.style.transform = `translate(${x + 16}px, ${y + 16}px)`
        e.textContent = `${t(`teeth3d.layers.${probe.layer}`)}\n${t('teeth3d.probe', { depth: mm(probe.depth), left: mm(probe.left), percent: Math.round(probe.progress * 100) })}`
      },
      onLabel: (fdi, x, y, alpha) => { const e = labels.current.get(fdi); if (e) { e.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`; e.style.opacity = String(alpha); e.style.visibility = alpha < 0.25 ? 'hidden' : 'visible' } },
      onPins: (pins) => callouts.current?.draw(on.numbers ? pins : []),
      onLost: setLost,
    }
    if (callouts.current) callouts.current.describe = (id) => {
      if (id.startsWith('canal:')) return [t('teeth3d.canal'), t(`teeth3d.canalNames.${id.slice(6)}`)]
      if (!model) return null
      if (id === 'crown' || id === 'root') return [t(`teeth3d.facts.${id === 'crown' ? 'crownHeight' : 'rootLength'}`), mm(measure(model)[id])]
      const span = cut?.measures[id as 'cusp' | 'wall' | 'dentin' | 'toPulp']
      return span ? [t(`teeth3d.cuts.${id}`), mm(span.mm)] : null
    }
    stage?.invalidate()
  })

  useEffect(() => {
    const node = host.current
    if (!asset || !node) return
    const relay = new Proxy({} as StageEvents, { get: (_, name: keyof StageEvents) => (...a: unknown[]) => (events.current?.[name] as ((...a: unknown[]) => void) | undefined)?.(...a) })
    let made: Stage
    try { made = new Stage(node, asset, relay, calm) } catch { setFailed(true); return }
    const layer = new Callouts(node.querySelector<HTMLElement>('[data-callouts]')!)
    callouts.current = layer; setStage(made)
    return () => { callouts.current = null; layer.dispose(); made.dispose(); setStage(null) }
  }, [asset, calm])

  // Order matters: new jaws first, then what is drawn on them, then the tooth that is taken out.
  useEffect(() => { stage?.setDentition({ upper, lower }) }, [stage, upper, lower])
  useEffect(() => { stage?.setPaint(paints) }, [stage, paints])
  useEffect(() => { stage?.setSelected(selected) }, [stage, selected])
  useEffect(() => { stage?.setView(view) }, [stage, view])
  useEffect(() => { stage?.setGums(gums) }, [stage, gums])
  useEffect(() => { stage?.setGape(gape) }, [stage, gape])
  useEffect(() => { stage?.setXray(on.depth) }, [stage, on.depth])
  useEffect(() => { stage?.setAlive(on.life) }, [stage, on.life])
  useEffect(() => {
    if (!stage) return
    if (!inside || !stage.focus(selected)) { stage.leave(); return }
    setAxis(naturalAxis(selected)); setShift(0); setStop('whole')
    if (slider.current) slider.current.value = '0'
    if (calm) return
    const area = root.current, film = setTimeout(() => stage.play(), 1500), cancel = () => clearTimeout(film)
    area?.addEventListener('pointerdown', cancel, { once: true })
    return () => { cancel(); area?.removeEventListener('pointerdown', cancel) }
  }, [stage, inside, selected, calm])

  // The picture is centred in what the panels leave free.
  useEffect(() => {
    const node = host.current
    if (!stage || !node) return
    const place = () => {
      const h = node.getBoundingClientRect(), box = (e: HTMLElement | null) => { const r = e?.getBoundingClientRect(); return r && r.width && r.top < h.bottom - 1 && r.bottom > h.top + 1 ? r : null }
      const r = box(rail.current), p = box(panel.current), d = box(dock.current), column = !!r && r.height > r.width
      const insets = { left: r && column ? r.right - h.left : 0, right: p ? h.right - p.left : 0, top: r && !column ? r.bottom - h.top : 52, bottom: d ? h.bottom - d.top : 0 }
      stage.setInsets(insets); if (callouts.current) callouts.current.insets = insets
    }
    const watch = new ResizeObserver(place)
    for (const e of [node, rail.current, panel.current, dock.current]) if (e) watch.observe(e)
    place()
    return () => watch.disconnect()
  }, [stage, on.numbers, full])

  useEffect(() => {
    const canvas = stage?.canvas
    if (!stage || !canvas) return
    canvas.tabIndex = 0; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `${t('chart.view3dLabel')} ${t('teeth3d.keys')}`); canvas.style.outlineOffset = '-4px'
    const press = (e: KeyboardEvent) => {
      const turn: Record<string, [number, number]> = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }, by = turn[e.key]
      if (by) stage.turnBy(...by)
      else if (e.key === '+' || e.key === '=') stage.zoomBy(1.15)
      else if (e.key === '-') stage.zoomBy(1 / 1.15)
      else if (e.key === 'Escape') setOpened(false)
      else return
      e.preventDefault()
    }
    canvas.addEventListener('keydown', press)
    return () => canvas.removeEventListener('keydown', press)
  }, [stage, t])

  useEffect(() => () => synth.dispose(), [synth])
  useEffect(() => {
    const before = heard.current
    heard.current = { selected, view }
    if (!sound) return
    if (before.selected !== selected) synth.cue('select')
    else if (before.view !== view) synth.cue('view')
  }, [selected, view, sound, synth])
  // a remembered "on" still needs one gesture before the browser lets anything sound
  const wake = () => { if (sound) synth.unlock() }
  const toggleSound = () => {
    const next = !sound
    setSound(next); writeSound('viewer', next)
    if (next) { synth.unlock(); synth.cue('select') }
  }

  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === root.current)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])

  const label = useCallback((node: HTMLButtonElement | null) => { if (node) labels.current.set(Number(node.dataset.tooth), node) }, [])
  const toggle = (d: Dimension) => {
    if (d === 'depth' && inside) { if (stop === 'whole') stage?.play(); else stage?.setOpen(0); return }
    if (d === 'time') setAt(null)
    setOn((o) => ({ ...o, [d]: !o[d] }))
  }
  const pressed = (d: Dimension) => (d === 'depth' && inside ? stop !== 'whole' : on[d])

  if (failed) return <ErrorState message={t('teeth3d.failed')} onRetry={() => { setFailed(false); setAsset(null); setAttempt((n) => n + 1) }} />
  return (
    <div ref={root} onPointerDownCapture={wake} onKeyDownCapture={wake} className={cn('dark @container flex flex-col overflow-hidden bg-[#040b16] text-fg', full ? 'h-full overflow-y-auto' : 'rounded-xl border border-line')}>
      <div className={cn('relative flex flex-col @3xl:block', full ? '@3xl:min-h-0 @3xl:flex-1' : '@3xl:h-[clamp(34rem,78vh,46rem)]')}>
        <div ref={host} className="relative h-[26rem] overflow-hidden @3xl:absolute @3xl:inset-0 @3xl:h-auto">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {asset && teeth.map((fdi) => {
              const marks = kinds.get(fdi)
              return (
                <button key={fdi} ref={label} type="button" tabIndex={-1} data-tooth={fdi} onClick={() => (fdi === selected ? enter(fdi) : onSelect(fdi))} style={{ opacity: 0 }}
                  className={cn('absolute left-0 top-0 flex flex-col items-center rounded px-1 text-[11px] font-semibold leading-tight text-white [text-shadow:0_0_4px_#000,0_0_2px_#000]', !inside && 'pointer-events-auto', selected === fdi && 'bg-brand text-brand-fg [text-shadow:none]')}>
                  {fdi}
                  {marks && <span className="flex gap-0.5 rounded bg-[#06121f]/85 px-0.5 py-px">{KIND_ORDER.filter((k) => marks.has(k)).map((k) => <Marker key={k} kind={k} colored />)}</span>}
                </button>
              )
            })}
            <div data-callouts className="absolute inset-0" />
            <div ref={tip} style={{ opacity: 0 }} className="absolute left-0 top-0 whitespace-pre rounded-md border border-brand/50 bg-[#06121f]/90 px-2 py-1 text-xs leading-relaxed tabular-nums" />
          </div>
          {(!stage || lost) && <div role="status" className="absolute inset-0 flex items-center justify-center bg-[#040b16]/80 text-sm text-muted">{t(lost ? 'teeth3d.lost' : 'teeth3d.loading')}</div>}
        </div>

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2.5 *:pointer-events-auto">
          <div className="flex min-w-0 items-center gap-2">
            {inside && <button type="button" onClick={leave} className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand px-2.5 text-xs font-semibold text-brand-fg hover:brightness-110"><ArrowLeft size={14} aria-hidden="true" />{t('teeth3d.back')}</button>}
            <select aria-label={t('teeth3d.pickTooth')} value={selected ?? ''} onChange={(e) => onSelect(Number(e.target.value))} className="h-8 min-w-0 max-w-60 rounded-lg border border-white/10 bg-[#071426]/80 px-2 text-xs text-fg">
              <option value="" disabled>{t('teeth3d.pickTooth')}</option>
              {[upper, lower].map((row, i) => <optgroup key={i} label={t(i ? 'chart.lower' : 'chart.upper')}>{row.map((n) => <option key={n} value={n}>{nameOf(n)}</option>)}</optgroup>)}
            </select>
          </div>
          <div className="flex shrink-0 gap-1">
            <button type="button" className={iconButton} aria-pressed={sound} aria-label={t('education.sound')} title={t('education.sound')} onClick={toggleSound}>{sound ? <Volume2 size={15} /> : <VolumeOff size={15} />}</button>
            <button type="button" className={iconButton} aria-label={t('teeth3d.zoomOut')} onClick={() => stage?.zoomBy(1 / 1.2)}><Minus size={15} /></button>
            <button type="button" className={iconButton} aria-label={t('teeth3d.zoomIn')} onClick={() => stage?.zoomBy(1.2)}><Plus size={15} /></button>
            {document.fullscreenEnabled && <button type="button" className={iconButton} aria-label={t(full ? 'teeth3d.exitFull' : 'teeth3d.full')}
              onClick={() => void (full ? document.exitFullscreen() : root.current?.requestFullscreen())?.catch(() => {})}>{full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>}
          </div>
        </div>

        <div ref={rail} role="group" aria-label={t('teeth3d.dimensions')} className="absolute left-2.5 top-[3.25rem] flex gap-1 @3xl:flex-col">
          {DIMENSIONS.map(({ id, mark }) => (
            <button key={id} type="button" aria-pressed={pressed(id)} title={t(`teeth3d.hints.${id}`)} aria-label={`${mark} · ${t(`teeth3d.dims.${id}`)}`} onClick={() => toggle(id)}
              className={cn('flex w-14 flex-col items-center rounded-lg border py-1 leading-tight transition @3xl:w-[4.25rem]', pressed(id) ? 'border-brand/70 bg-brand/20 text-white' : 'border-white/10 bg-[#071426]/80 text-muted hover:text-fg')}>
              <strong className="text-sm">{mark}</strong><span className="text-[10px]">{t(`teeth3d.dims.${id}`)}</span>
            </button>
          ))}
        </div>

        {on.numbers && asset && (
          <aside ref={panel} aria-label={t('teeth3d.dims.numbers')} className={cn(glass, 'order-1 m-2.5 p-3.5 @3xl:absolute @3xl:bottom-2.5 @3xl:right-2.5 @3xl:top-[3.25rem] @3xl:m-0 @3xl:w-72 @3xl:overflow-y-auto')}>
            <h3 className="mb-3 text-sm font-semibold">{inside ? nameOf(selected) : t('teeth3d.chartNumbers')}</h3>
            {inside && model
              ? <ToothNumbers model={model} fdi={selected} stop={stop} cut={cut?.measures ?? null} active={active} surfaces={surfaces} onStop={go} onSurfaces={onSurfaces} />
              : <ChartNumbers active={active} teeth={teeth} />}
          </aside>
        )}

        <div ref={dock} className={cn('m-2.5 space-y-2 @3xl:absolute @3xl:bottom-2.5 @3xl:left-2.5 @3xl:m-0', on.numbers ? '@3xl:right-[19.25rem]' : '@3xl:right-2.5')}>
          {on.time && (
            <div className={cn(glass, 'px-3 py-2')}>
              {history.isError ? <p role="alert" className="text-xs text-danger">{errorMessage(history.error, t)}</p>
                : history.data ? <Timeline entries={history.data.filter((e) => teeth.includes(e.tooth))} at={at} onAt={setAt} /> : <p className="text-xs text-muted">{t('teeth3d.loadingHistory')}</p>}
            </div>
          )}
          {inside ? (
            <div className={cn(glass, 'space-y-2 px-3 py-2.5')}>
              <div className="flex items-center gap-3">
                <button type="button" aria-label={t(playing ? 'teeth3d.pause' : 'teeth3d.playOpen')} onClick={() => (playing ? stage?.pause() : stage?.play())}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-brand-fg hover:brightness-110">{playing ? <Pause size={18} /> : <Play size={18} />}</button>
                <div className="min-w-0 flex-1">
                  <input ref={slider} type="range" min={0} max={1} step={0.01} defaultValue={0} aria-label={t('teeth3d.opening')} aria-valuetext={t(`teeth3d.stops.${stop}`)} onChange={(e) => stage?.setOpen(Number(e.target.value))} className="block h-6 w-full accent-[#2dd4bf]" />
                  <div className="flex justify-between gap-1">
                    {STAGES.map((s) => <button key={s} type="button" aria-pressed={stop === s} onClick={() => go(s)} className={cn('rounded px-1.5 py-0.5 text-xs font-medium', stop === s ? 'bg-brand/25 text-white' : 'text-muted hover:text-fg')}>{t(`teeth3d.stops.${s}`)}</button>)}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/10 pt-2">
                <Segments label={t('teeth3d.cut')} value={axis} options={AXES.map((id) => ({ id, text: t(`teeth3d.axes.${id}`) }))} onChange={(a) => { setAxis(a); setShift(0); stage?.setCut(a, 0) }} />
                {cut && <Slider label={t('teeth3d.shift')} value={shift} min={cut.range[0]} max={cut.range[1]} step={(cut.range[1] - cut.range[0]) / 40} text={mm(shift)} onChange={(v) => { setShift(v); stage?.setCut(axis, v) }} />}
              </div>
            </div>
          ) : (
            <div className={cn(glass, 'flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5')}>
              <Segments label={t('teeth3d.view')} value={view} options={VIEWS.map((id) => ({ id, text: t(`teeth3d.views.${id}`) }))} onChange={(v) => { if (v === view) stage?.setView(v); setView(v) }} />
              {on.form && <>
                <Segments label={t('teeth3d.gums')} value={gums} options={GUMS.map((id) => ({ id, text: t(`teeth3d.gumModes.${id}`) }))} onChange={setGums} />
                <Slider label={t('teeth3d.gape')} value={gape} min={0} max={1} step={0.02} text={`${Math.round(gape * 100)} %`} onChange={setGape} />
              </>}
              {selected === null ? <p className="text-xs text-muted">{t('teeth3d.hint')}</p>
                : <button type="button" onClick={() => enter(selected)} className="ml-auto flex h-9 items-center gap-2 rounded-lg bg-brand px-3.5 text-sm font-semibold text-brand-fg hover:brightness-110"><ScanSearch size={16} aria-hidden="true" />{t('teeth3d.open', { tooth: selected })}</button>}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/10 px-3 py-2 text-[11px] text-muted">
        <ul aria-label={t('chart.legend')} className="flex flex-wrap gap-x-3 gap-y-1">{KIND_ORDER.map((k) => <li key={k} className="inline-flex items-center gap-1"><Marker kind={k} colored />{t(`chart.kinds.${k}`)}</li>)}</ul>
        <p>{t('chart.view3dNote')} <a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noreferrer" className="underline hover:text-fg">BodyParts3D, © The Database Center for Life Science, CC BY 4.0</a> {t('teeth3d.modified')}</p>
      </div>
      <p role="status" className="sr-only">{inside ? `${nameOf(selected)}, ${t(isUpper(selected) ? 'chart.upper' : 'chart.lower')}, ${t(isLeft(selected) ? 'teeth3d.leftSide' : 'teeth3d.rightSide')}. ${t(`teeth3d.stops.${stop}`)}` : ''}</p>
    </div>
  )
}
