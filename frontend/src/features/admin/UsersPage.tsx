import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from '@/components/icons'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, Card, ErrorState, Field, Input, PageHeader, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post, put } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { ROLES, type UserDto } from '@/lib/types'
import { MfaResetDialog } from './MfaResetDialog'

export function UsersPage() {
  const { t } = useTranslation()
  const { user, can } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState<UserDto | null>(null)
  const q = useQuery({ queryKey: ['users'], queryFn: () => get<UserDto[]>('/api/users') })
  const mfa = useQuery({ queryKey: ['users-mfa'], queryFn: () => get<{ userId: string; enabled: boolean }[]>('/api/users/mfa'), enabled: can(P.usersManage) })
  const hasMfa = (id: string) => mfa.data?.find((m) => m.userId === id)?.enabled
  const isOwner = (u: { roles: string[] } | null) => !!u?.roles.includes('Owner')
  const toggle = useMutation({
    mutationFn: (u: UserDto) => put(`/api/users/${u.id}/active`, { isActive: !u.isActive }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['users'] }),
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const th = 'px-4 py-3 font-medium'
  return (
    <div>
      <PageHeader title={t('users.title')} subtitle={t('users.clinicalNote')} actions={<Button onClick={() => setAdding(true)}><Plus size={16} /> {t('users.add')}</Button>} />
      <Card>
        {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : !q.data ? <Skeleton className="m-4 h-40" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs uppercase tracking-wide text-muted"><tr>
                <th scope="col" className={th}>{t('users.fullName')}</th><th scope="col" className={th}>{t('users.email')}</th>
                <th scope="col" className={th}>{t('users.role')}</th><th scope="col" className={th}>{t('users.status')}</th>
                <th scope="col" className={th}>{t('security2fa.users.column')}</th>
                <th scope="col" className={th}><span className="sr-only">{t('common.actions')}</span></th></tr></thead>
              <tbody className="divide-y divide-line">
                {q.data.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium"><Link to={u.id === user?.id ? '/profile' : `/users/${u.id}`} className="inline-flex min-h-11 items-center text-brand hover:underline">{u.fullName}</Link></td><td className="px-4 py-3 text-muted">{u.email}</td>
                    <td className="px-4 py-3">{u.roles.map((r) => t(`users.roles.${r}`, r)).join(', ')}</td>
                    <td className="px-4 py-3"><Badge tone={u.isActive ? 'success' : 'neutral'}>{u.isActive ? t('users.active') : t('users.inactive')}</Badge></td>
                    <td className="px-4 py-3">{hasMfa(u.id) === undefined ? '—' : <Badge tone={hasMfa(u.id) ? 'success' : 'neutral'}>{hasMfa(u.id) ? t('security.on') : t('security.off')}</Badge>}</td>
                    <td className="px-4 py-3 text-right">
                      {u.id !== user?.id && hasMfa(u.id) && (!isOwner(u) || isOwner(user)) && <Button size="sm" variant="ghost" onClick={() => setResetting(u)}>{t('security2fa.users.reset')}</Button>}
                      {u.id !== user?.id && <Button size="sm" variant="ghost" loading={toggle.isPending && toggle.variables?.id === u.id} onClick={() => toggle.mutate(u)}>{u.isActive ? t('users.deactivate') : t('users.activate')}</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <AddUserDialog open={adding} onOpenChange={setAdding} />
      {resetting && <MfaResetDialog target={resetting} onClose={() => setResetting(null)} />}
    </div>
  )
}

function AddUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const toast = useToast()
  const req = t('common.required')
  const hint = t('setup.passwordHint')
  const schema = z.object({
    fullName: z.string().trim().min(1, req).max(200), email: z.string().trim().email(), role: z.string().min(1, req),
    password: z.string().min(12, hint).regex(/\d/, hint).regex(/[a-z]/, hint).regex(/[A-Z]/, hint),
  })
  type V = z.infer<typeof schema>
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<V>({ resolver: zodResolver(schema), defaultValues: { role: 'Receptionist' } })
  const m = useMutation({
    mutationFn: (v: V) => post('/api/users', v),
    onSuccess: () => { toast.success(t('users.created_ok')); void qc.invalidateQueries({ queryKey: ['users'] }); reset(); onOpenChange(false) },
    onError: (e) => {
      const fe = fieldErrors(e)
      for (const [k, msg] of Object.entries(fe)) setError(k as keyof V, { message: msg })
      if (!Object.keys(fe).length) toast.error(errorMessage(e, t))
    },
  })
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('users.add')}>
      <form className="space-y-4" noValidate onSubmit={(e) => void handleSubmit((v) => m.mutate(v))(e)}>
        <Field label={t('users.fullName')} error={errors.fullName?.message}>{(a) => <Input autoFocus autoComplete="off" {...a} {...register('fullName')} />}</Field>
        <Field label={t('users.email')} error={errors.email?.message}>{(a) => <Input type="email" autoComplete="off" {...a} {...register('email')} />}</Field>
        <Field label={t('users.role')} error={errors.role?.message}>{(a) => <Select {...a} {...register('role')}>{ROLES.filter((r) => r !== 'Owner').map((r) => <option key={r} value={r}>{t(`users.roles.${r}`)}</option>)}</Select>}</Field>
        <Field label={t('users.password')} hint={hint} error={errors.password?.message}>{(a) => <Input type="password" autoComplete="new-password" {...a} {...register('password')} />}</Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button type="submit" loading={m.isPending}>{t('common.create')}</Button>
        </div>
      </form>
    </Modal>
  )
}
