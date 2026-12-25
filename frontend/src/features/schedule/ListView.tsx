import { useTranslation } from 'react-i18next'
import { EmptyState } from '@/components/ui/primitives'
import type { VisitHandlers } from './handlers'
import { StatusBadge } from './StatusBadge'
import { formatTime } from './time'
import type { Visit } from './types'
import { VisitActions } from './VisitActions'
import { VisitMeta } from './VisitMeta'
import { WaitNote } from './WaitNote'

export function ListView({ visits, timeZone, now, handlers }: { visits: Visit[]; timeZone: string; now: number; handlers: VisitHandlers }) {
  const { t, i18n } = useTranslation()
  if (!visits.length) return <div className="rounded-card border border-line bg-surface"><EmptyState title={t('schedule.empty')} hint={t('planner.emptyHint')} /></div>
  return (
    <ul className="divide-y divide-line rounded-card border border-line bg-surface">
      {visits.map((v) => (
        <li key={v.id} className="flex break-inside-avoid flex-wrap items-center gap-3 p-3">
          <div className="w-28 shrink-0 text-sm tabular-nums"><span className="font-semibold">{formatTime(v.startsAt, timeZone, i18n.language)}</span> – {formatTime(v.endsAt, timeZone, i18n.language)}</div>
          <div className="min-w-40 flex-1 break-words">
            <div className="font-medium">{v.patientName}</div>
            <div className="text-xs text-muted">{[v.dentistName, v.chairName, v.reason].filter(Boolean).join(' · ')}</div>
            <WaitNote visit={v} now={now} className="text-xs" />
            <VisitMeta visit={v} />
          </div>
          <StatusBadge status={v.status} />
          <VisitActions visit={v} handlers={handlers} />
        </li>
      ))}
    </ul>
  )
}
