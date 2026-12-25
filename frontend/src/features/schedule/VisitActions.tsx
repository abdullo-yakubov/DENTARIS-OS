import * as DM from '@radix-ui/react-dropdown-menu'
import { useTranslation } from 'react-i18next'
import { Ban, Check, Menu, RouteIcon } from '@/components/icons'
import { Button } from '@/components/ui/primitives'
import { P, useAuth } from '@/lib/auth'
import { cn } from '@/lib/utils'
import { isCancellable, isMovable, nextStatus, statusTargets } from './status'
import type { Visit } from './types'
import type { VisitHandlers } from './handlers'

const item = 'flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2'

/** One-click next status plus the full menu, for the list and flow views. */
export function VisitActions({ visit, handlers }: { visit: Visit; handlers: VisitHandlers }) {
  const { t } = useTranslation()
  const { can } = useAuth()
  if (!can(P.appointmentsWrite) || !isCancellable(visit.status)) return null
  const next = nextStatus(visit.status)
  const busy = handlers.busyId === visit.id
  const nextLabel = next ? t(`planner.action.${next}`) : ''
  return (
    <div className="flex shrink-0 items-center gap-1 print:hidden">
      {next && <Button size="sm" variant="secondary" className="min-h-11" loading={busy} onClick={() => handlers.setStatus(visit, next)}>{nextLabel}</Button>}
      <DM.Root>
        <DM.Trigger disabled={busy} aria-label={`${t('common.actions')}: ${visit.patientName}`}
          className="grid h-11 w-11 place-items-center rounded-md hover:bg-surface-2">
          <Menu size={18} aria-hidden />
        </DM.Trigger>
        <DM.Portal>
          <DM.Content align="end" sideOffset={4} className="animate-fade-in z-50 min-w-48 rounded-lg border border-line bg-surface p-1 shadow-card">
            {statusTargets(visit.status).map((s) => (
              <DM.Item key={s} className={item} onSelect={() => handlers.setStatus(visit, s)}><Check size={16} aria-hidden />{t(`planner.action.${s}`)}</DM.Item>
            ))}
            {isMovable(visit.status) && <DM.Item className={item} onSelect={() => handlers.move(visit)}><RouteIcon size={16} aria-hidden />{t('planner.action.move')}</DM.Item>}
            <DM.Item className={cn(item, 'text-danger')} onSelect={() => handlers.cancel(visit)}><Ban size={16} aria-hidden />{t('schedule.cancelAppt')}</DM.Item>
          </DM.Content>
        </DM.Portal>
      </DM.Root>
    </div>
  )
}
