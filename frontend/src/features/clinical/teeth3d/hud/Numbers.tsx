import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { ToothEntry } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Marker } from '../../ToothMarker'
import { KIND_ORDER, MARK } from '../../toothMarks'
import { measure, parseSurfaces, SURFACES, type CutMeasures } from '../anatomy'
import type { Layer, ToothModel } from '../asset'
import type { Stop } from '../hero'
import { statsOf, surfacesWithEntries, toggleSurface } from '../record'
import { Count, Ring } from './parts'

const LAYERS: { id: Layer; color: string; stop: Stop }[] = [
  { id: 'enamel', color: '#e8f1f5', stop: 'enamel' }, { id: 'dentin', color: '#e5b866', stop: 'dentin' },
  { id: 'cementum', color: '#b07f52', stop: 'whole' }, { id: 'pulp', color: '#f0627a', stop: 'pulp' },
]

function useNumber() {
  const { i18n } = useTranslation()
  return useMemo(() => {
    const make = (digits: number, style?: 'percent') => { const f = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: digits, minimumFractionDigits: style ? 0 : digits, ...(style && { style }) }); return (n: number) => f.format(n) }
    return { whole: make(0), one: make(1), percent: make(0, 'percent'), percent1: make(1, 'percent') }
  }, [i18n.language])
}

const Title = ({ children }: { children: string }) => <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{children}</h4>

/** Numbers of the chart: everything here is counted from the entries of the patient. */
export function ChartNumbers({ active, teeth }: { active: ToothEntry[]; teeth: number[] }) {
  const { t } = useTranslation(), n = useNumber(), s = statsOf(active, teeth), most = Math.max(1, ...Object.values(s.kinds))
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Ring slices={[{ id: 'teeth', share: s.teeth / s.total, color: '#2dd4bf' }]}><strong className="text-xl"><Count value={s.teeth / s.total} format={n.percent} /></strong></Ring>
        <p className="text-sm"><strong className="block text-lg"><Count value={s.teeth} format={n.whole} /> / {s.total}</strong><span className="text-xs text-muted">{t('teeth3d.teethWithEntries')}</span></p>
      </div>
      <div>
        <Title>{t('teeth3d.entries')}</Title>
        <ul className="space-y-1.5 text-xs">
          {KIND_ORDER.map((k) => (
            <li key={k}>
              <div className="flex items-center gap-1.5"><Marker kind={k} colored /><span className="flex-1">{t(`chart.kinds.${k}`)}</span><strong><Count value={s.kinds[k]} format={n.whole} /></strong></div>
              <div className="mt-1 h-1 rounded-full bg-white/10" aria-hidden="true"><div className="h-1 rounded-full transition-all duration-500" style={{ width: `${(s.kinds[k] / most) * 100}%`, background: MARK[k].color }} /></div>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <Title>{t('teeth3d.plan')}</Title>
        {s.planned === 0 ? <p className="text-xs text-muted">{t('teeth3d.noPlan')}</p> : (
          <p className="text-xs text-muted"><strong className="mr-1.5 text-lg text-fg"><Count value={s.done / s.planned} format={n.percent} /></strong>{t('teeth3d.planOf', { done: s.done, all: s.planned })}</p>
        )}
      </div>
    </div>
  )
}

/** Numbers of one tooth: what it is made of, how large it is, what the cut shows, what the chart says about it. */
export function ToothNumbers({ model, fdi, stop, cut, active, surfaces, onStop, onSurfaces }: {
  model: ToothModel; fdi: number; stop: Stop; cut: CutMeasures | null; active: ToothEntry[]; surfaces: string
  onStop: (stop: Stop) => void; onSurfaces?: ((text: string) => void) | undefined
}) {
  const { t } = useTranslation(), n = useNumber(), m = useMemo(() => measure(model), [model]), mm = (v: number) => `${n.one(v)} ${t('teeth3d.mm')}`
  const current = stop === 'whole' ? undefined : stop, marked = surfacesWithEntries(active, fdi), chosen = parseSurfaces(surfaces)
  const facts: [string, string][] = [
    ['crownHeight', mm(m.crown)], ['rootLength', mm(m.root)], ['width', mm(m.width)], ['depth', mm(m.depth)], ['roots', String(m.roots)], ['canals', String(m.canals)],
  ]
  const cuts: [string, number][] = cut ? [['cusp', cut.cusp.mm], ['wall', cut.wall.mm], ['dentin', cut.dentin.mm], ['toPulp', cut.toPulp.mm]] : []
  const rows = (list: [string, string][], prefix: string) => (
    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-xs">{list.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{t(`teeth3d.${prefix}.${k}`)}</dt><dd className="text-right font-semibold tabular-nums">{v}</dd></div>)}</dl>
  )
  return (
    <div className="space-y-4">
      <div>
        <Title>{t('teeth3d.madeOf')}</Title>
        <div className="flex items-center gap-3">
          <Ring active={current} slices={LAYERS.map((l) => ({ id: l.id, color: l.color, share: m.share[l.id] }))}>
            <strong className="text-lg leading-none">{current ? <Count key="share" value={m.share[current]} format={n.percent1} /> : <Count key="volume" value={m.total} format={n.whole} />}</strong>
            <span className="mt-0.5 text-[10px] text-muted">{current ? t(`teeth3d.layers.${current}`) : t('teeth3d.mm3')}</span>
          </Ring>
          <ul className="min-w-0 flex-1 space-y-0.5 text-xs">
            {LAYERS.map((l) => (
              <li key={l.id}>
                <button type="button" onClick={() => onStop(l.stop)} aria-pressed={current === l.id} className={cn('flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left hover:bg-white/10', current === l.id && 'bg-white/10')}>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: l.color }} aria-hidden="true" />
                  <span className="flex-1">{t(`teeth3d.layers.${l.id}`)}</span><strong className="tabular-nums">{n.percent1(m.share[l.id])}</strong>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-2 text-xs text-muted">{t(`teeth3d.about.${stop}`)}</p>
      </div>
      {cuts.length > 0 && stop !== 'whole' && <div><Title>{t('teeth3d.onCut')}</Title>{rows(cuts.map(([k, v]) => [k, mm(v)]), 'cuts')}</div>}
      <div><Title>{t('teeth3d.size')}</Title>{rows(facts, 'facts')}</div>
      <div>
        <Title>{t('teeth3d.surfacesTitle')}</Title>
        <p className="mb-1.5 text-xs text-muted">{t('teeth3d.surfacesOf', { n: marked.length, percent: n.percent(marked.length / 5) })}</p>
        <div role="group" aria-label={t('chart.surfaces')} className="flex gap-1">
          {SURFACES.map((s) => {
            const has = marked.includes(s), on = chosen.includes(s)
            return (
              <button key={s} type="button" disabled={!onSurfaces} aria-pressed={on} title={t(`teeth3d.surfaceNames.${s}`)} aria-label={`${t(`teeth3d.surfaceNames.${s}`)}${has ? `, ${t('teeth3d.hasEntry')}` : ''}`}
                onClick={() => onSurfaces?.(toggleSurface(surfaces, s))}
                className={cn('relative h-8 flex-1 rounded-md border text-xs font-semibold', on ? 'border-brand bg-brand text-brand-fg' : 'border-line text-fg', onSurfaces && !on && 'hover:bg-white/10')}>
                {s}{has && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />}
              </button>
            )
          })}
        </div>
        {onSurfaces && <p className="mt-1.5 text-[11px] text-muted">{t('teeth3d.surfacesHint')}</p>}
      </div>
      <p className="border-t border-line pt-2 text-[11px] text-muted">{t('teeth3d.average')}{model.derived && ` ${t('teeth3d.derived')}`}</p>
    </div>
  )
}
