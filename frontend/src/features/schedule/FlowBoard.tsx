import { useTranslation } from 'react-i18next'
import type { AppointmentStatus } from '@/lib/types'
import { cn } from '@/lib/utils'
import type { VisitHandlers } from './handlers'
import { isFreed } from './status'
import { StatusBadge } from './StatusBadge'
import { formatTime } from './time'
import type { Visit } from './types'
import { VisitActions } from './VisitActions'
import { VisitMeta } from './VisitMeta'
import { WaitNote } from './WaitNote'
import { waitLevel, waitingMinutes } from './waiting'

const columns: Array<{ key: 'expected' | 'waiting' | 'treatment' | 'done'; statuses: AppointmentStatus[] }> = [
  { key: 'expected', statuses: ['Scheduled', 'Confirmed'] },
  { key: 'waiting', statuses: ['Arrived'] },
  { key: 'treatment', statuses: ['InProgress'] },
  { key: 'done', statuses: ['Completed'] },
]

export function FlowBoard({ visits, timeZone, now, handlers }: { visits: Visit[]; timeZone: string; now: number; handlers: VisitHandlers }) {
  const { t, i18n } = useTranslation()
  const hidden = visits.filter((v) => isFreed(v.status)).length
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {columns.map((col) => {
          const rows = visits.filter((v) => col.statuses.includes(v.status))
          // Longest waiting first: they need attention.
          if (col.key === 'waiting') rows.sort((a, b) => (waitingMinutes(b, now) ?? 0) - (waitingMinutes(a, now) ?? 0))
          return (
            <section key={col.key} aria-labelledby={`flow-${col.key}`} className="rounded-card border border-line bg-surface-2 p-2">
              <h2 id={`flow-${col.key}`} className="flex justify-between px-1 py-1 text-sm font-semibold"><span>{t(`planner.flow.${col.key}`)}</span><span className="tabular-nums text-muted">{rows.length}</span></h2>
              {rows.length === 0 ? <p className="px-1 py-6 text-center text-sm text-muted">{t(`planner.flow.${col.key}Empty`)}</p> : (
                <ul className="space-y-2">
                  {rows.map((v) => {
                    const wait = v.status === 'Arrived' ? waitingMinutes(v, now) : null
                    const level = wait === null ? 'normal' : waitLevel(wait)
                    return (
                      <li key={v.id} className={cn('space-y-2 rounded-lg border bg-surface p-3', level === 'veryLong' ? 'border-danger' : level === 'long' ? 'border-warning' : 'border-line')}>
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium">{v.patientName}</span>
                          <span className="shrink-0 text-sm tabular-nums">{formatTime(v.startsAt, timeZone, i18n.language)}</span>
                        </div>
                        <div className="text-xs text-muted">{[v.dentistName, v.chairName, v.reason].filter(Boolean).join(' · ')}</div>
                        <VisitMeta visit={v} />
                        <WaitNote visit={v} now={now} className="text-sm" />
                        <div className="flex flex-wrap items-center justify-between gap-2"><StatusBadge status={v.status} /><VisitActions visit={v} handlers={handlers} /></div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )
        })}
      </div>
      {hidden > 0 && <p className="mt-2 text-xs text-muted">{t('planner.flow.hidden', { n: hidden })}</p>}
    </>
  )
}
