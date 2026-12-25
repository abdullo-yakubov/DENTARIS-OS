import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertTriangle, ShieldCheck } from '@/components/icons'
import { Button, Card, ErrorState, Field, Input, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, put } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'

interface MfaPolicy {
  requiredRoles: string[]
  gracePeriodDays: number
  availableRoles: string[]
  callerHasMfa: boolean
  usersWithoutMfa: number
}

/** Settings block: which roles must use a second factor. The server enforces it; this only edits the policy. */
export function MfaPolicySection() {
  const { can } = useAuth()
  return can(P.clinicManage) ? <PolicyCard /> : null
}

function PolicyCard() {
  const { t } = useTranslation()
  const q = useQuery({ queryKey: ['mfa-policy'], queryFn: () => get<MfaPolicy>('/api/security/mfa-policy') })
  return (
    <Card className="mt-4 max-w-xl p-5">
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><ShieldCheck size={18} aria-hidden /> {t('security2fa.policy.title')}</h2>
      <p className="mb-3 text-sm text-muted">{t('security2fa.policy.hint')}</p>
      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data ? <Skeleton className="h-32 w-full" />
        : <PolicyForm policy={q.data} />}
    </Card>
  )
}

function PolicyForm({ policy }: { policy: MfaPolicy }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [roles, setRoles] = useState<string[]>(policy.requiredRoles)
  const [days, setDays] = useState(String(policy.gracePeriodDays))
  const save = useMutation({
    mutationFn: () => put<MfaPolicy>('/api/security/mfa-policy', { requiredRoles: roles, gracePeriodDays: Number(days) }),
    onSuccess: (saved) => {
      qc.setQueryData(['mfa-policy'], saved)
      void qc.invalidateQueries({ queryKey: ['mfa-requirement'] })
      toast.success(t('security2fa.policy.saved'))
    },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const toggle = (role: string, on: boolean) => setRoles((current) => (on ? [...current, role] : current.filter((r) => r !== role)))

  return (
    <form className="grid gap-3 text-sm" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <fieldset>
        <legend className="mb-1 font-medium">{t('security2fa.policy.roles')}</legend>
        <div className="grid sm:grid-cols-2">
          {policy.availableRoles.map((role) => (
            <label key={role} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="h-4 w-4" checked={roles.includes(role)} onChange={(e) => toggle(role, e.target.checked)} />
              {t(`users.roles.${role}`, role)}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t('security2fa.policy.grace')} hint={t('security2fa.policy.graceHint')}>
        {(a) => <Input {...a} type="number" min={0} max={90} required value={days} onChange={(e) => setDays(e.target.value)} />}
      </Field>
      {!policy.callerHasMfa && roles.length > 0 && (
        <div role="alert" className="flex gap-2 rounded-md bg-warning/15 p-3">
          <AlertTriangle size={18} className="shrink-0 text-warning" aria-hidden />
          <p>{t('security2fa.policy.selfWarning')} <Link className="text-brand underline" to="/security">{t('security2fa.gate.setUp')}</Link></p>
        </div>
      )}
      {policy.usersWithoutMfa > 0 && <p className="text-muted">{t('security2fa.policy.without', { count: policy.usersWithoutMfa })}</p>}
      <div className="flex justify-end"><Button type="submit" className="h-11" loading={save.isPending}>{t('common.save')}</Button></div>
    </form>
  )
}
