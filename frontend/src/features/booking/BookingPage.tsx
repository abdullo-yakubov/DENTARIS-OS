import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { useClinic } from '../schedule/queries'
import { formatDateTime } from '../schedule/time'
import { BookingSettingsPanel } from './BookingSettings'
import { ConfirmDialog, DeclineDialog } from './ConfirmDialog'
import type { BookingRequest, BookingRequestPage, BookingStatus } from './types'

const STATUSES: BookingStatus[] = ['New', 'Confirmed', 'Declined']

export function BookingPage() {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const { timeZone } = useClinic()
  const [status, setStatus] = useState<BookingStatus>('New')
  const [confirming, setConfirming] = useState<BookingRequest | null>(null)
  const [declining, setDeclining] = useState<BookingRequest | null>(null)
  const list = useInfiniteQuery({
    queryKey: ['booking', 'requests', status], refetchInterval: status === 'New' ? 60_000 : false,
    queryFn: ({ pageParam }) => get<BookingRequestPage>(`/api/booking/requests?status=${status}&skip=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.hasMore ? pages.reduce((sum, p) => sum + p.items.length, 0) : undefined),
  })
  const count = useQuery({ queryKey: ['booking', 'count'], refetchInterval: 60_000, queryFn: () => get<{ new: number }>('/api/booking/requests/count') })
  const rows = list.data?.pages.flatMap((p) => p.items) ?? []
  const canDecline = can(P.appointmentsWrite)
  const canConfirm = canDecline && can(P.patientsWrite)
  const when = (iso: string) => formatDateTime(iso, timeZone, i18n.language)

  return (
    <>
      <PageHeader title={t('booking.title')} subtitle={t('booking.subtitle', { zone: timeZone })} />
      <div role="group" aria-label={t('booking.title')} className="mb-4 flex flex-wrap gap-2">
        {STATUSES.map((s) => (
          <Button key={s} variant={s === status ? 'primary' : 'secondary'} aria-pressed={s === status} className="min-h-11" onClick={() => setStatus(s)}>
            {t(`booking.tab.${s}`)}{s === 'New' && count.data && count.data.new > 0 ? ` (${count.data.new})` : ''}
          </Button>
        ))}
      </div>

      {list.isError ? <Card><ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} /></Card>
        : !list.data ? <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
        : rows.length === 0 ? <Card><EmptyState title={t(`booking.empty.${status}`)} /></Card>
        : (
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.id}>
                <Card className="animate-fade-in space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{r.lastName} {r.firstName}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {r.slotFree !== null && <Badge tone={r.slotFree ? 'success' : 'warning'}>{t(r.slotFree ? 'booking.free' : 'booking.busy')}</Badge>}
                      <span className="font-mono text-xs text-muted">{r.reference}</span>
                    </div>
                  </div>
                  <p className="text-sm"><span className="font-medium tabular-nums">{when(r.startsAt)}</span> · {r.dentistName} · {t('booking.minutes', { count: r.durationMinutes })}</p>
                  <p className="text-sm"><a className="inline-flex min-h-11 items-center text-brand underline" href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}>{r.phone}</a></p>
                  {r.comment && <p className="whitespace-pre-line break-words text-sm text-muted">{r.comment}</p>}
                  <p className="text-xs text-muted">{t('booking.received', { at: when(r.createdAt) })}</p>
                  {r.heldUntil && <p className="text-xs text-muted">{t('booking.heldUntil', { at: when(r.heldUntil) })}</p>}
                  {r.heldByOther && <p className="text-xs text-warning">{t('booking.heldByOther')}</p>}
                  {r.status === 'New' && r.matches.length > 0 && (
                    <p className="text-xs text-warning">{t('booking.matches')}: {r.matches.map((m) => `${m.fullName} (№ ${m.number})`).join(', ')}</p>
                  )}
                  {r.handledAt && <p className="text-xs text-muted">{t('booking.handled', { by: r.handledByName ?? '—', at: when(r.handledAt) })}</p>}
                  {r.declineReason && <p className="break-words text-sm">{t('booking.reason')}: {r.declineReason}</p>}
                  {r.status === 'New' && canDecline && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {canConfirm && <Button className="min-h-11" onClick={() => setConfirming(r)}>{t('booking.confirm.action')}</Button>}
                      <Button variant="secondary" className="min-h-11" onClick={() => setDeclining(r)}>{t('booking.decline.action')}</Button>
                    </div>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      {list.hasNextPage && (
        <Button variant="secondary" className="mt-3 min-h-11" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {t('booking.more')}
        </Button>
      )}

      {can(P.clinicManage) && <BookingSettingsPanel />}
      {confirming && <ConfirmDialog request={confirming} timeZone={timeZone} onClose={() => setConfirming(null)} />}
      {declining && <DeclineDialog request={declining} onClose={() => setDeclining(null)} />}
    </>
  )
}
