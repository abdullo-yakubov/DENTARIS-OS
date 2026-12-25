import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ui/dialog'
import { Button, Field, Input } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { post } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { UserDto } from '@/lib/types'

/** Removes a colleague's second factor. The server re-checks the password, the roles and records the reason. */
export function MfaResetDialog({ target, onClose }: { target: UserDto; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [password, setPassword] = useState('')
  const [reason, setReason] = useState('')
  const m = useMutation({
    mutationFn: () => post(`/api/users/${target.id}/mfa/reset`, { password, reason: reason.trim() }),
    onSuccess: () => {
      toast.success(t('security2fa.users.done'))
      void qc.invalidateQueries({ queryKey: ['users-mfa'] })
      onClose()
    },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('security2fa.users.title')} description={t('security2fa.users.description', { name: target.fullName })}>
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <Field label={t('security2fa.users.reason')}>{(a) => <Input {...a} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <Field label={t('security2fa.users.password')}>{(a) => <Input {...a} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="danger" loading={m.isPending} disabled={!reason.trim() || !password}>{t('security2fa.users.reset')}</Button>
        </div>
      </form>
    </Modal>
  )
}
