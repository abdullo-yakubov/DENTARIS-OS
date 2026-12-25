import { Pause, Play } from '@/components/icons'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ToothEntry } from '@/lib/types'
import { MARK } from '../../toothMarks'
import { Shape } from '../../ToothMarker'
import { intlLocale } from '@/lib/format'

const STEPS = 100, DAY = 86_400_000

/** The chart as a film: from the first entry to today. `at` is null at the right end, which means "now". */
export function Timeline({ entries, at, onAt }: { entries: ToothEntry[]; at: number | null; onAt: (at: number | null) => void }) {
  const { t, i18n } = useTranslation()
  const [now] = useState(() => Date.now())
  const [playing, setPlaying] = useState(false)
  const first = useMemo(() => Math.min(now - DAY, ...entries.map((e) => Date.parse(e.recordedAt))) - DAY / 2, [entries, now])
  const step = at === null ? STEPS : Math.round(((at - first) / (now - first)) * STEPS)

  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      const next = step + 1
      if (next >= STEPS) { setPlaying(false); onAt(null) } else onAt(first + ((now - first) * next) / STEPS)
    }, 80)
    return () => clearTimeout(timer)
  }, [playing, step, first, now, onAt])

  const marks = useMemo(() => {
    const rows = [-9, -9, -9]
    return entries.map((e) => ({ e, x: ((Date.parse(e.recordedAt) - first) / (now - first)) * 100 })).sort((a, b) => a.x - b.x).map(({ e, x }) => {
      const free = rows.findIndex((end) => x - end > 1.6), row = free < 0 ? 0 : free
      rows[row] = x
      return { id: e.id, kind: e.kind, x, row }
    })
  }, [entries, first, now])

  if (entries.length === 0) return <p className="text-xs text-muted">{t('teeth3d.noHistory')}</p>
  const text = at === null ? t('teeth3d.today') : new Date(at).toLocaleDateString(intlLocale(i18n.language))
  return (
    <div className="flex items-center gap-3">
      <button type="button" aria-label={t(playing ? 'teeth3d.pause' : 'teeth3d.playTime')} onClick={() => { if (!playing && step >= STEPS) onAt(first); setPlaying(!playing) }}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-brand-fg hover:brightness-110">{playing ? <Pause size={16} /> : <Play size={16} />}</button>
      <div className="min-w-0 flex-1">
        <div className="relative mx-2 h-8" aria-hidden="true">
          {marks.map((m) => <svg key={m.id} viewBox="0 0 12 12" width="9" height="9" className="absolute -translate-x-1/2" style={{ left: `${m.x}%`, bottom: m.row * 10, color: MARK[m.kind].color }}><Shape shape={MARK[m.kind].shape} /></svg>)}
        </div>
        <input type="range" min={0} max={STEPS} step={1} value={step} aria-label={t('teeth3d.timeline')} aria-valuetext={text} className="block h-5 w-full accent-[#2dd4bf]"
          onChange={(e) => { const v = Number(e.target.value); setPlaying(false); onAt(v >= STEPS ? null : first + ((now - first) * v) / STEPS) }} />
      </div>
      <strong className="w-24 shrink-0 text-right text-sm tabular-nums" title={t('teeth3d.timeNote')}>{text}</strong>
    </div>
  )
}
