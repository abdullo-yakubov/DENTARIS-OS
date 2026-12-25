import { useTranslation } from 'react-i18next'
import { Ban, CalendarCheck, CalendarDays, CheckCircle2, DoorOpen, Stethoscope, UserMinus, type LucideIcon } from '@/components/icons'
import { Badge } from '@/components/ui/primitives'
import type { AppointmentStatus } from '@/lib/types'
import { statusTone } from './status'

const icons: Record<AppointmentStatus, LucideIcon> = {
  Scheduled: CalendarDays, Confirmed: CalendarCheck, Arrived: DoorOpen, InProgress: Stethoscope, Completed: CheckCircle2, Cancelled: Ban, NoShow: UserMinus,
}

/** The status shape alone, for places too small for the chip. The caller provides the text. */
export function StatusIcon({ status }: { status: AppointmentStatus }) {
  const Icon = icons[status]
  return <Icon size={12} className="shrink-0" aria-hidden />
}

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const { t } = useTranslation()
  const Icon = icons[status]
  return (
    <Badge tone={statusTone(status)}>
      <Icon size={12} className="mr-1" aria-hidden />{t(`schedule.status.${status}`)}
    </Badge>
  )
}
