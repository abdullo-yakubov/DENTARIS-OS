import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { get } from '@/lib/api'
import { formatDateTime } from '../schedule/time'
import type { BookingHold } from './types'

/**
 * Warns staff that a pending online request holds the chosen time. A warning only: booking stays possible.
 * Renders nothing while the time is incomplete, free or unknown.
 */
export function HoldNotice({ dentistId, startsAt, durationMinutes, timeZone }: {
  dentistId: string; startsAt: string; durationMinutes: number; timeZone: string
}) {
  const { t, i18n } = useTranslation()
  const start = Date.parse(startsAt)
  const enabled = !!dentistId && !Number.isNaN(start) && durationMinutes > 0
  const q = useQuery({
    queryKey: ['booking', 'holds', dentistId, startsAt, durationMinutes], enabled,
    queryFn: () => {
      const query = new URLSearchParams({
        from: new Date(start).toISOString(), to: new Date(start + durationMinutes * 60_000).toISOString(), dentistId,
      })
      return get<BookingHold[]>(`/api/booking/holds?${query.toString()}`)
    },
  })
  const hold = enabled ? q.data?.[0] : undefined
  if (!hold) return null
  return (
    <p role="status" className="text-sm text-warning">
      {t('booking.holdWarning', { until: formatDateTime(hold.heldUntil, timeZone, i18n.language) })}
    </p>
  )
}
