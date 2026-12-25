import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { CalendarPlus, Phone } from '@/components/icons'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { ApiError, get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { invalidateSchedule } from './queries'
import { formatDateTime } from './time'
import type { Candidate, OpenSlot } from './types'

/** "Who can come?" for a free slot. Mount only while open. */
export function CandidatesDialog({ slot, timeZone, onClose }: { slot: OpenSlot; timeZone: string; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: ['schedule', 'candidates', slot.dentistId, slot.startsAt, slot.durationMinutes],
    queryFn: () => get<Candidate[]>(`/api/schedule/candidates?${new URLSearchParams({ dentistId: slot.dentistId, startsAt: slot.startsAt, durationMinutes: String(slot.durationMinutes) })}`),
  })
  const book = useMutation({
    mutationFn: (c: Candidate) => {
      const time = { dentistId: slot.dentistId, startsAt: slot.startsAt, durationMinutes: slot.durationMinutes, chairId: slot.chairId }
      // A plan item's note is clinical text: it is deliberately not copied into the visit reason, which reception can read.
      return c.source === 'waitlist' ? post(`/api/waitlist/${c.id}/book`, time) : post('/api/appointments', { ...time, patientId: c.patientId, reason: null })
    },
    onSuccess: () => { toast.success(t('schedule.created_ok')); invalidateSchedule(qc); onClose() },
    onError: (e) => { toast.error(e instanceof ApiError && e.status === 409 ? t('planner.conflict') : errorMessage(e, t)); invalidateSchedule(qc) },
  })
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('planner.who')}
      description={`${formatDateTime(slot.startsAt, timeZone, i18n.language)} · ${t('planner.minutes', { n: slot.durationMinutes })}`}>
      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data ? <Skeleton className="h-32" />
        : q.data.length === 0 ? <EmptyState title={t('planner.candidates.empty')} hint={t('planner.candidates.emptyHint')} /> : (
          <ul className="divide-y divide-line">
            {q.data.map((c) => (
              <li key={`${c.source}-${c.id}`} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-48 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{c.patientName}</span><Badge tone={c.source === 'plan' ? 'blue' : 'neutral'}>{t(`planner.candidates.${c.source}`)}</Badge></div>
                  <div className="text-xs text-muted">{c.reasons.map((r) => t(`planner.reason.${r}`, r)).join(', ')}</div>
                  {c.note && <div className="text-sm">{c.note}</div>}
                  {c.phone && <a className="inline-flex min-h-11 items-center gap-1 text-sm text-brand" href={`tel:${c.phone}`}><Phone size={14} aria-hidden />{c.phone}</a>}
                </div>
                {can(P.appointmentsWrite) && (
                  <Button className="min-h-11" disabled={book.isPending} loading={book.isPending && book.variables?.id === c.id} onClick={() => book.mutate(c)}>
                    <CalendarPlus size={16} aria-hidden />{t('planner.candidates.book')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
    </Modal>
  )
}
