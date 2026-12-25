import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CalendarPlus, ClockIcon, Phone, Plus, UserMinus } from '@/components/icons'
import { Badge, Button, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { useClinic, useDentists, useNow } from '../schedule/queries'
import { formatDateKey, todayKey } from '../schedule/time'
import { AddDialog } from './AddDialog'
import { BookDialog } from './BookDialog'
import { waitFlags } from './priority'
import { queueAge } from './queueAge'
import { Reminders } from './Reminders'
import { RemoveDialog } from './RemoveDialog'
import type { WaitItem } from './types'

export function WaitlistPage() {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const write = can(P.appointmentsWrite)
  const [adding, setAdding] = useState(false)
  const [booking, setBooking] = useState<WaitItem | null>(null)
  const [removing, setRemoving] = useState<WaitItem | null>(null)
  const now = useNow(60_000)
  const clinic = useClinic()
  const dentists = useDentists()
  const list = useQuery({ queryKey: ['waitlist'], queryFn: () => get<WaitItem[]>('/api/waitlist') })

  return (
    <div>
      <PageHeader title={t('waitlist.title')} subtitle={t('waitlist.subtitle')}
        actions={write ? <Button className="min-h-11 print:hidden" onClick={() => setAdding(true)}><Plus size={16} aria-hidden />{t('waitlist.add')}</Button> : undefined} />
      {list.isError && list.data && <p role="alert" className="mb-3 rounded-lg bg-warning/10 p-3 text-sm text-warning">{t('planner.queue.stale')}</p>}
      {list.data && list.data.length > 1 && <p className="mb-3 text-sm text-muted">{t('planner.queue.order')}</p>}
      {list.isError && !list.data ? <ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} /> : !list.data ? <Skeleton className="h-40" />
        : list.data.length === 0 ? <div className="rounded-card border border-line bg-surface"><EmptyState title={t('waitlist.empty')} hint={t('planner.waitlistHint')}
          action={write ? <Button className="min-h-11" onClick={() => setAdding(true)}><Plus size={16} aria-hidden />{t('waitlist.add')}</Button> : undefined} /></div> : (
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {list.data.map((w, index) => {
              const age = queueAge(w.createdAt, now)
              const flags = waitFlags(w, todayKey(clinic.timeZone, now), now)
              return (
                <li key={w.id} className="flex break-inside-avoid flex-wrap items-center gap-3 p-3">
                  <div className="w-32 shrink-0 text-sm tabular-nums" title={t('planner.queue.caption')}>
                    <span className="block font-semibold">{t('planner.queue.position', { n: index + 1 })}</span>
                    <span className="flex items-center gap-1 text-muted"><ClockIcon size={14} className="shrink-0" aria-hidden />{t(`planner.queue.${age.unit}`, { n: age.n })}</span>
                  </div>
                  <div className="min-w-40 flex-1 break-words">
                    <div className="font-medium">{w.patientName}</div>
                    <div className="text-xs text-muted">
                      {[
                        w.dentistName ?? t('waitlist.anyDentist'),
                        (w.preferredFrom || w.preferredTo) && `${t('waitlist.preferred')}: ${w.preferredFrom ? formatDateKey(w.preferredFrom, i18n.language) : '…'} — ${w.preferredTo ? formatDateKey(w.preferredTo, i18n.language) : '…'}`,
                        w.note,
                      ].filter(Boolean).join(' · ')}
                    </div>
                    {flags.length > 0 && (
                      <ul className="my-1 flex flex-wrap gap-1">
                        {flags.map((f) => (
                          <li key={f}><Badge tone={f === 'long' ? 'neutral' : f === 'closing' ? 'warning' : 'danger'}><AlertTriangle size={12} className="mr-1" aria-hidden />{t(`planner.queue.flags.${f}`)}</Badge></li>
                        ))}
                      </ul>
                    )}
                    {w.phone && <a className="inline-flex min-h-11 items-center gap-1 text-sm text-brand" href={`tel:${w.phone}`}><Phone size={14} aria-hidden />{w.phone}</a>}
                  </div>
                  {write && (
                    <div className="flex flex-wrap gap-2 print:hidden">
                      <Button className="min-h-11" disabled={!clinic.data} onClick={() => setBooking(w)}><CalendarPlus size={16} aria-hidden />{t('planner.findTime')}</Button>
                      <Button variant="ghost" className="min-h-11" onClick={() => setRemoving(w)}><UserMinus size={16} aria-hidden />{t('waitlist.remove')}</Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}

      <Reminders timeZone={clinic.timeZone} />

      {adding && <AddDialog dentists={dentists.data ?? []} onClose={() => setAdding(false)} />}
      {booking && clinic.data && <BookDialog item={booking} dentists={dentists.data ?? []} timeZone={clinic.timeZone} slotMinutes={clinic.data.slotMinutes} onClose={() => setBooking(null)} />}
      {removing && <RemoveDialog item={removing} onClose={() => setRemoving(null)} />}
    </div>
  )
}
