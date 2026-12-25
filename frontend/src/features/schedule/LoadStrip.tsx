import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadBar } from './LoadBar'
import type { ScheduleDay } from './types'

export function LoadStrip({ day, dentistId, showBars }: { day: ScheduleDay; dentistId: string; showBars: boolean }) {
  const { t } = useTranslation()
  const s = day.summary
  const waits = s.waitSamples > 0 && s.averageWaitMinutes !== null && s.longestWaitMinutes !== null
    ? t('planner.stats.waitCaption', { average: s.averageWaitMinutes, longest: s.longestWaitMinutes, samples: s.waitSamples })
    : t('planner.stats.noWaits')
  const stats = [
    { key: 'utilization', value: `${s.utilizationPercent}%`, caption: t('planner.loadHint', { booked: s.bookedMinutes, capacity: s.capacityMinutes }) + '. ' + t('planner.stats.utilizationCaption') },
    { key: 'waiting', value: String(s.waitingNow), caption: waits },
    { key: 'inProgress', value: String(s.inProgress), caption: t('planner.stats.inProgressCaption') },
    { key: 'completed', value: String(s.completed), caption: t('planner.stats.completedCaption', { total: s.total }) },
    { key: 'noShows', value: String(s.noShows), caption: t('planner.stats.noShowsCaption') },
  ]
  const [narrow] = useState(() => window.matchMedia?.('(max-width: 767px)').matches ?? false)
  const dentists = day.dentists.filter((d) => !dentistId || d.dentistId === dentistId)
  const body = (
    <>
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {stats.map((x) => (
          <div key={x.key} className="min-w-0 rounded-card border border-line bg-surface p-3">
            <dt className="text-xs text-muted">{t(`planner.stats.${x.key}`)}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{x.value}</dd>
            <dd className="break-words text-xs text-muted">{x.caption}</dd>
          </div>
        ))}
      </dl>
      {dentistId && <p className="mt-1 text-xs text-muted">{t('planner.stats.allDentistsNote')}</p>}
      {showBars && dentists.length > 0 && (
        <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
          {dentists.map((d) => (
            <li key={d.dentistId} className="min-w-0 text-sm"><span className="block truncate">{d.name}</span><LoadBar load={d} name={d.name} /></li>
          ))}
        </ul>
      )}
    </>
  )
  // On a phone the day list comes first; the figures are one tap away.
  return (
    <section aria-label={t('planner.stats.title')} className="mb-4 print:hidden">
      {narrow ? (
        <details>
          <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 rounded-card border border-line bg-surface px-3 py-2 text-sm">
            <span className="font-semibold">{t('planner.stats.title')}</span>
            {stats.slice(0, 2).map((x) => <span key={x.key} className="text-muted">{t(`planner.stats.${x.key}`)}: <span className="tabular-nums text-fg">{x.value}</span></span>)}
          </summary>
          <div className="mt-2">{body}</div>
        </details>
      ) : body}
    </section>
  )
}
