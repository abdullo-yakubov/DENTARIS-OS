import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing, Phone } from '@/components/icons'
import { EmptyState, ErrorState, Select, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { AppointmentStatus } from '@/lib/types'
import { StatusBadge } from '../schedule/StatusBadge'
import { formatDateTime } from '../schedule/time'
import type { Reminder } from './types'

export function Reminders({ timeZone }: { timeZone: string }) {
  const { t, i18n } = useTranslation()
  const [hours, setHours] = useState(48)
  const q = useQuery({ queryKey: ['reminders', hours], queryFn: () => get<Reminder[]>(`/api/reminders?hours=${hours}`) })
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><BellRing size={20} className="text-brand" aria-hidden />{t('waitlist.reminders')}</h2>
        <Select aria-label={t('waitlist.window')} className="h-11 w-48 print:hidden" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
          {[24, 48, 72, 168].map((h) => <option key={h} value={h}>{t('waitlist.nextHours', { count: h })}</option>)}
        </Select>
      </div>
      <p className="mb-3 text-sm text-muted">{t('waitlist.remindersHint')}</p>
      {q.isError && !q.data ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : !q.data ? <Skeleton className="h-24" />
        : q.data.length === 0 ? <EmptyState title={t('waitlist.noReminders')} /> : (
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {q.data.map((r) => (
              <li key={r.appointmentId} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <div className="font-medium">{r.patientName}</div>
                  <div className="text-muted">{formatDateTime(r.startsAt, timeZone, i18n.language)} · {r.dentistName}</div>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={r.status as AppointmentStatus} />
                  {r.phone && <a className="inline-flex min-h-11 items-center gap-1 text-brand" href={`tel:${r.phone}`}><Phone size={14} aria-hidden />{r.phone}</a>}
                </div>
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}
