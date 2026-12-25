import { useTranslation } from 'react-i18next'
import { dayText, today } from './common'

const time = (date: string) => Date.parse(date)

/** Elapsed share of the planned treatment time, with a mark for every visit. */
export function OrthoProgress({ start, end, visits }: { start: string | null; end: string | null; visits: string[] }) {
  const { t, i18n } = useTranslation()
  if (!start || !end || time(end) <= time(start)) return <p className="mb-4 text-sm text-muted">{t('specialty.ortho.noDates')}</p>
  const percent = (date: string) => Math.max(0, Math.min(100, ((time(date) - time(start)) / (time(end) - time(start))) * 100))
  const elapsed = Math.round(percent(today()))
  return (
    <div className="mb-5">
      <p className="mb-2 text-sm">{t('specialty.ortho.elapsed', { percent: elapsed, visits: visits.length })}</p>
      <div role="progressbar" aria-label={t('specialty.ortho.progress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={elapsed}
        className="relative h-3 rounded-full bg-surface-2">
        <div className="h-full rounded-full bg-brand/60 transition-[width] motion-reduce:transition-none" style={{ width: `${elapsed}%` }} />
        {visits.map((v, i) => (
          <span key={i} title={dayText(v, i18n.language)} className="absolute -top-1 h-5 w-1 -translate-x-1/2 rounded bg-fg" style={{ left: `${percent(v)}%` }} />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs tabular-nums text-muted">
        <span>{dayText(start, i18n.language)}</span>
        <span>{dayText(end, i18n.language)}</span>
      </div>
    </div>
  )
}
