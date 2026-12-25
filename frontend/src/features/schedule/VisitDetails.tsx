import { useTranslation } from 'react-i18next'
import { Ban, Check, RouteIcon } from '@/components/icons'
import { Modal } from '@/components/ui/dialog'
import { Button } from '@/components/ui/primitives'
import { VisitSterilization } from '@/features/inventory/SterilizationVisit'
import type { VisitHandlers } from './handlers'
import { isCancellable, isMovable, statusTargets } from './status'
import { StatusBadge } from './StatusBadge'
import { formatTime } from './time'
import type { Visit } from './types'
import { VisitMeta } from './VisitMeta'
import { WaitNote } from './WaitNote'

/** Full facts about one visit and its actions. Mount only while open. */
export function VisitDetails({ visit: v, timeZone, now, canWrite, handlers, onClose }: {
  visit: Visit; timeZone: string; now: number; canWrite: boolean; handlers: VisitHandlers; onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const run = (action: () => void) => { onClose(); action() }
  const rows = [
    [t('schedule.dentist'), v.dentistName],
    [t('planner.chair'), v.chairName ?? t('planner.noChair')],
    [t('schedule.reason'), v.reason],
  ] as const
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={v.patientName}
      description={`${formatTime(v.startsAt, timeZone, i18n.language)} – ${formatTime(v.endsAt, timeZone, i18n.language)}`}>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-3"><StatusBadge status={v.status} /><WaitNote visit={v} now={now} /></div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {rows.map(([label, value]) => value && (
            <div key={label} className="contents"><dt className="text-muted">{label}</dt><dd className="break-words">{value}</dd></div>
          ))}
        </dl>
        <VisitMeta visit={v} />
        <VisitSterilization appointmentId={v.id} />
        {canWrite && isCancellable(v.status) && (
          <div className="flex flex-wrap gap-2 pt-2">
            {statusTargets(v.status).map((s, i) => (
              <Button key={s} variant={i === 0 ? 'primary' : 'secondary'} className="min-h-11" disabled={handlers.busyId === v.id}
                onClick={() => run(() => handlers.setStatus(v, s))}><Check size={16} aria-hidden />{t(`planner.action.${s}`)}</Button>
            ))}
            {isMovable(v.status) && <Button variant="secondary" className="min-h-11" disabled={handlers.busyId === v.id} onClick={() => run(() => handlers.move(v))}><RouteIcon size={16} aria-hidden />{t('planner.action.move')}</Button>}
            <Button variant="ghost" className="min-h-11 text-danger" disabled={handlers.busyId === v.id} onClick={() => run(() => handlers.cancel(v))}><Ban size={16} aria-hidden />{t('schedule.cancelAppt')}</Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
