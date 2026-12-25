import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Phone } from '@/components/icons'
import { Modal } from '@/components/ui/dialog'
import { Button, ErrorState, Field, Input, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useClinic } from '../schedule/queries'
import { formatDateTime } from '../schedule/time'
import type { ExposureReport } from './SterilizationApi'

/** A mandatory reason before a reversing or recall entry is written. */
export function ReasonDialog({ title, description, path, onClose }: { title: string; description?: string; path: string | null; onClose: () => void }) {
  return (
    <Modal open={!!path} onOpenChange={(o) => { if (!o) onClose() }} title={title} {...(description ? { description } : {})}>
      {path && <ReasonForm path={path} onClose={onClose} />}
    </Modal>
  )
}

function ReasonForm({ path, onClose }: { path: string; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [reason, setReason] = useState('')
  const m = useMutation({
    mutationFn: () => post(path, { reason: reason.trim() }),
    onSuccess: () => { toast.success(t('common.saved')); onClose() },
    onError: (e) => toast.error(errorMessage(e, t)),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['sterilization'] }), qc.invalidateQueries({ queryKey: ['ops', 'sterilization'] })]),
  })
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); m.mutate() }}>
      <Field label={t('sterilization.reason')}>{(a) => <Input {...a} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      <Button type="submit" variant="danger" disabled={!reason.trim() || m.isPending}>{t('sterilization.confirm')}</Button>
    </form>
  )
}

/** Which visits (and, with permission, which patients) a cycle was used for. */
export function ExposureDialog({ cycleId, batchCode, onClose }: { cycleId: string | null; batchCode: string; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <Modal open={!!cycleId} onOpenChange={(o) => { if (!o) onClose() }} title={t('sterilization.exposureTitle', { batch: batchCode })}>
      {cycleId && <ExposureList cycleId={cycleId} />}
    </Modal>
  )
}

function ExposureList({ cycleId }: { cycleId: string }) {
  const { t, i18n } = useTranslation()
  const { timeZone } = useClinic()
  const q = useQuery({ queryKey: ['sterilization', 'exposure', cycleId], queryFn: () => get<ExposureReport>(`/api/sterilization/cycles/${cycleId}/exposure`) })
  if (q.isError) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
  if (!q.data) return <Skeleton className="h-24" />
  if (!q.data.visits.length) return <p className="text-sm text-muted">{t('sterilization.noExposure')}</p>
  return (
    <>
      {q.data.namesHidden && <p className="mb-2 text-sm text-warning">{t('sterilization.namesHidden')}</p>}
      <ul className="divide-y divide-line text-sm">
        {q.data.visits.map((v) => (
          <li key={v.useId} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <div className="font-medium">{v.patientName ?? formatDateTime(v.visitAt, timeZone, i18n.language)}</div>
              {v.patientName && <div className="text-xs text-muted">{formatDateTime(v.visitAt, timeZone, i18n.language)}{v.patientNumber != null ? ` · ${t('sterilization.patientNumber', { n: v.patientNumber })}` : ''}</div>}
            </div>
            <div className="flex flex-wrap gap-2">
              {v.phone && <Button asChild size="sm" variant="secondary"><a href={`tel:${v.phone}`}><Phone className="size-4" />{v.phone}</a></Button>}
              {v.patientId && <Button asChild size="sm" variant="ghost"><Link to={`/patients/${v.patientId}`}>{t('sterilization.openCard')}</Link></Button>}
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
