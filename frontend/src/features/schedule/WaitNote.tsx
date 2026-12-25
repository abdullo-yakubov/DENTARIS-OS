import { useTranslation } from 'react-i18next'
import { AlertTriangle, ClockIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import type { Visit } from './types'
import { waitLevel, waitingMinutes } from './waiting'

const tone = { normal: 'text-muted', long: 'font-semibold text-warning', veryLong: 'font-semibold text-danger' }

/** Running wait of an arrived patient; nothing for any other status. */
export function WaitNote({ visit, now, className }: { visit: Visit; now: number; className?: string }) {
  const { t } = useTranslation()
  const minutes = visit.status === 'Arrived' ? waitingMinutes(visit, now) : null
  if (minutes === null) return null
  const level = waitLevel(minutes)
  const Icon = level === 'normal' ? ClockIcon : AlertTriangle
  return (
    <span className={cn('flex items-center gap-1 tabular-nums', tone[level], className)}>
      <Icon size={12} className="shrink-0" aria-hidden />
      <span className="truncate">{t(level === 'normal' ? 'planner.flow.waits' : 'planner.flow.longWait', { n: minutes })}</span>
    </span>
  )
}
