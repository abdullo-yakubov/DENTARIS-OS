import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ui/dialog'
import { Button, Field, Input } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { post } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { invalidateSchedule } from './queries'
import type { Visit } from './types'

/** Mount only while open. The reason is required: the server rejects an empty one. */
export function CancelDialog({ visit, onClose, onCancelled }: { visit: Visit; onClose: () => void; onCancelled: (visit: Visit) => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [reason, setReason] = useState('')
  const m = useMutation({
    mutationFn: () => post(`/api/appointments/${visit.id}/cancel`, { reason: reason.trim() }),
    onSuccess: () => { toast.success(t('schedule.cancelled_ok')); invalidateSchedule(qc); onCancelled(visit) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('schedule.cancelAppt')} description={visit.patientName}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) m.mutate() }}>
        <Field label={t('schedule.cancelReason')}>{(a) => <Input {...a} autoFocus required value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />}</Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" className="min-h-11" onClick={onClose}>{t('common.back')}</Button>
          <Button type="submit" variant="danger" className="min-h-11" disabled={!reason.trim()} loading={m.isPending}>{t('schedule.cancelAppt')}</Button>
        </div>
      </form>
    </Modal>
  )
}
