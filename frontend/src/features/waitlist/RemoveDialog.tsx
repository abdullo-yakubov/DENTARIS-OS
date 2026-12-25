import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ui/dialog'
import { Button, Field, Input } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { post } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { invalidateSchedule } from '../schedule/queries'
import type { WaitItem } from './types'

/** Mount only while open. */
export function RemoveDialog({ item, onClose }: { item: WaitItem; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [reason, setReason] = useState('')
  const m = useMutation({
    mutationFn: () => post(`/api/waitlist/${item.id}/remove`, { reason: reason.trim() }),
    onSuccess: () => { toast.success(t('common.saved')); invalidateSchedule(qc); onClose() },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('waitlist.remove')} description={item.patientName}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) m.mutate() }}>
        <Field label={t('waitlist.reason')}>{(a) => <Input {...a} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <Button type="submit" variant="danger" className="min-h-11" disabled={!reason.trim()} loading={m.isPending}>{t('waitlist.remove')}</Button>
      </form>
    </Modal>
  )
}
