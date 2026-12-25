import type { CSSProperties, HTMLAttributes } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check, RouteIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { cardLayout } from './cardLayout'
import type { VisitHandlers } from './handlers'
import { isCancellable, nextStatus } from './status'
import { StatusBadge, StatusIcon } from './StatusBadge'
import { toHHMM } from './time'
import type { Visit } from './types'
import { WaitNote } from './WaitNote'
import { waitingMinutes } from './waiting'

/** One visit in the day grid. Everything that does not fit is in the tooltip, the accessible name and the details dialog. */
export function VisitCard({ visit: v, start, end, height, lanes, now, canWrite, movable, handlers, onOpen, dragProps, style, dimmed }: {
  visit: Visit; start: number; end: number; height: number; lanes: number; now: number; canWrite: boolean; movable: boolean
  handlers: VisitHandlers; onOpen: () => void; dragProps: HTMLAttributes<HTMLDivElement>; style: CSSProperties; dimmed: boolean
}) {
  const { t } = useTranslation()
  const layout = cardLayout(height)
  const time = `${toHHMM(start)}–${toHHMM(end)}`
  const status = t(`schedule.status.${v.status}`)
  const wait = v.status === 'Arrived' ? waitingMinutes(v, now) : null
  const missed = v.previousNoShows > 0 ? t('planner.missed', { n: v.previousNoShows }) : null
  const summary = [time, v.patientName, status, wait === null ? null : t('planner.flow.waits', { n: wait }), v.reason, v.dentistName, v.chairName, v.phone, missed]
    .filter(Boolean).join(' · ')
  const next = canWrite && isCancellable(v.status) ? nextStatus(v.status) : undefined
  // Side-by-side cards are too narrow for a second control; the details dialog has it.
  const quick = next && lanes === 1 ? next : undefined
  const warn = missed && <AlertTriangle size={12} className="shrink-0 text-warning" aria-hidden />

  return (
    <div {...dragProps} title={summary} style={style}
      className={cn('schedule-block absolute flex overflow-hidden rounded-lg border border-line border-l-4 border-l-brand bg-surface text-xs leading-4 shadow-card',
        movable && 'cursor-grab select-none', dimmed && 'opacity-40')}>
      <button type="button" onClick={onOpen} aria-label={summary} aria-haspopup="dialog"
        className={cn('flex min-w-0 flex-1 flex-col px-1 text-left', layout === 'line' ? 'justify-center' : 'justify-start py-1')}>
        {layout === 'line' && (
          <span className="flex w-full items-center gap-1">
            <StatusIcon status={v.status} />
            <span className="shrink-0 tabular-nums">{toHHMM(start)}</span>
            <span className="truncate font-semibold">{v.patientName}</span>
            {warn}
          </span>
        )}
        {layout === 'two' && (
          <>
            <span className="block w-full truncate font-semibold"><span className="tabular-nums">{time}</span> {v.patientName}</span>
            <span className="flex w-full items-center gap-1 text-muted">
              <StatusIcon status={v.status} />
              {wait === null ? <span className="truncate">{[status, v.reason].filter(Boolean).join(' · ')}</span> : <WaitNote visit={v} now={now} className="min-w-0" />}
              {warn}
            </span>
          </>
        )}
        {layout === 'full' && (
          <>
            <span className="block w-full truncate tabular-nums text-muted">{time}</span>
            <span className="block w-full truncate font-semibold">{v.patientName}</span>
            {v.reason && <span className="block w-full truncate text-muted">{v.reason}</span>}
            <span className="block w-full overflow-hidden whitespace-nowrap"><StatusBadge status={v.status} /></span>
            {wait !== null ? <WaitNote visit={v} now={now} className="w-full" />
              : missed && <span className="flex w-full items-center gap-1 text-warning">{warn}<span className="truncate">{missed}</span></span>}
          </>
        )}
      </button>
      {quick && (
        <button type="button" data-no-drag disabled={handlers.busyId === v.id} onClick={() => handlers.setStatus(v, quick)}
          aria-label={`${t(`planner.action.${quick}`)}: ${v.patientName}`} title={t(`planner.action.${quick}`)}
          className="grid w-11 shrink-0 place-items-center border-l border-line hover:bg-surface-2 disabled:opacity-50 print:hidden">
          <Check size={16} aria-hidden />
        </button>
      )}
      {movable && (
        <span data-drag-handle aria-hidden className="hidden w-8 shrink-0 touch-none place-items-center border-l border-line text-muted [@media(pointer:coarse)]:grid">
          <RouteIcon size={14} />
        </span>
      )}
    </div>
  )
}
