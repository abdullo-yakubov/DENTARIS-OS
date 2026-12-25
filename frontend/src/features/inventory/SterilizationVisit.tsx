import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, ShieldAlert, ShieldCheck } from '@/components/icons'
import { Button, ErrorState, Field, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { useClinic } from '../schedule/queries'
import { formatDateTime } from '../schedule/time'
import type { SterileCycle, SterileUse } from './SterilizationApi'
import { ReasonDialog } from './SterilizationDialogs'

/** Sterile packs used at one visit: link, and cancel by a reversing entry. Renders nothing without read access. */
export function VisitSterilization({ appointmentId }: { appointmentId: string }) {
  const { can } = useAuth()
  if (!can(P.inventoryRead) && !can(P.clinicalRead)) return null
  return <VisitPacks key={appointmentId} appointmentId={appointmentId} write={can(P.inventoryWrite) || can(P.clinicalWrite)} />
}

function VisitPacks({ appointmentId, write }: { appointmentId: string; write: boolean }) {
  const { t, i18n } = useTranslation()
  const { timeZone } = useClinic()
  const [adding, setAdding] = useState(false)
  const [cancelling, setCancelling] = useState<SterileUse | null>(null)
  const q = useQuery({ queryKey: ['sterilization', 'visit', appointmentId], queryFn: () => get<SterileUse[]>(`/api/sterilization/visits/${appointmentId}`) })
  const at = (iso: string) => formatDateTime(iso, timeZone, i18n.language)
  return (
    <section aria-label={t('sterilization.visitTitle')} className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4" aria-hidden />{t('sterilization.visitTitle')}</h3>
      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : !q.data ? <Skeleton className="h-12" /> :
        q.data.length === 0 ? <p className="text-sm text-muted">{t('sterilization.empty')}</p> : (
          <ul className="divide-y divide-line text-sm">
            {q.data.map((u) => (
              <li key={u.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className={cn('min-w-0 break-words', u.cancelled && 'text-muted')}>
                  <div className={cn('font-mono font-medium', u.cancelled && 'line-through')}>{u.packLabel}</div>
                  <div className="text-xs text-muted">{u.equipmentName} · {at(u.runAt)}</div>
                  <div className="text-xs text-muted">{t('sterilization.recordedBy', { name: u.recordedByName ?? '—', at: at(u.recordedAt) })}</div>
                  {u.cancelled && u.cancelledAt && <div className="text-xs">{t('sterilization.cancelledBy', { name: u.cancelledByName ?? '—', at: at(u.cancelledAt), reason: u.cancelReason ?? '' })}</div>}
                  {u.failed && !u.cancelled && <div className="mt-1 flex items-center gap-1 text-xs font-medium text-danger"><ShieldAlert className="size-3.5" aria-hidden />{t('sterilization.failedWarning')}</div>}
                </div>
                {write && !u.cancelled && <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setCancelling(u)}>{t('sterilization.cancelLink')}</Button>}
              </li>
            ))}
          </ul>
        )}
      {write && (adding
        ? <LinkForm appointmentId={appointmentId} onDone={() => setAdding(false)} />
        : <Button type="button" size="sm" variant="secondary" className="min-h-11" onClick={() => setAdding(true)}><Plus className="size-4" />{t('sterilization.add')}</Button>)}
      <ReasonDialog title={t('sterilization.cancelLink')} path={cancelling ? `/api/sterilization/uses/${cancelling.id}/cancel` : null} onClose={() => setCancelling(null)} />
    </section>
  )
}

/** Not a form element: the component may be placed inside another form. */
function LinkForm({ appointmentId, onDone }: { appointmentId: string; onDone: () => void }) {
  const { t, i18n } = useTranslation()
  const { timeZone } = useClinic()
  const toast = useToast()
  const qc = useQueryClient()
  const [cycleId, setCycleId] = useState('')
  const q = useQuery({ queryKey: ['sterilization', 'usable', appointmentId], queryFn: () => get<SterileCycle[]>(`/api/sterilization/cycles?appointmentId=${appointmentId}`) })
  const m = useMutation({
    mutationFn: () => post(`/api/sterilization/visits/${appointmentId}`, { cycleId }),
    onSuccess: () => { toast.success(t('common.saved')); onDone() },
    onError: (e) => toast.error(errorMessage(e, t)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['sterilization'] }),
  })
  if (q.isError) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
  if (!q.data) return <Skeleton className="h-10" />
  if (!q.data.length) return <p className="text-sm text-warning">{t('sterilization.noCycles')}</p>
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-48 flex-1">
        <Field label={t('sterilization.cycle')}>{(a) => (
          <Select {...a} value={cycleId} onChange={(e) => setCycleId(e.target.value)}>
            <option value="">{t('sterilization.choose')}</option>
            {q.data.map((c) => <option key={c.id} value={c.id}>{c.packLabel} · {formatDateTime(c.runAt, timeZone, i18n.language)} · {c.equipmentName}</option>)}
          </Select>
        )}</Field>
      </div>
      <Button type="button" disabled={!cycleId || m.isPending} onClick={() => m.mutate()}>{t('sterilization.add')}</Button>
    </div>
  )
}
