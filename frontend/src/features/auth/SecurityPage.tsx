import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ShieldCheck } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, ErrorState, Field, Input, PageHeader, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { QrCode } from './QrCode'

interface MfaStatus { enabled: boolean; recoveryCodesLeft: number }
interface MfaSetup { sharedKey: string; otpAuthUri: string }
interface RecoveryCodes { recoveryCodes: string[] }

export function SecurityPage() {
  const { t } = useTranslation()
  return (
    <div>
      <PageHeader title={t('security.title')} />
      <MfaCard />
    </div>
  )
}

function MfaCard() {
  const { t } = useTranslation()
  const toast = useToast(); const qc = useQueryClient()
  const q = useQuery({ queryKey: ['mfa'], queryFn: () => get<MfaStatus>('/api/auth/mfa') })
  const [setup, setSetup] = useState<MfaSetup | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null) // shown once, kept only in component state
  const [code, setCode] = useState(''); const [password, setPassword] = useState('')
  const [disabling, setDisabling] = useState(false)
  const done = () => { setCode(''); setPassword(''); void qc.invalidateQueries({ queryKey: ['mfa'] }); void qc.invalidateQueries({ queryKey: ['mfa-requirement'] }) }
  const onError = (e: unknown) => toast.error(errorMessage(e, t))

  const start = useMutation({ mutationFn: () => post<MfaSetup>('/api/auth/mfa/setup'), onSuccess: setSetup, onError })
  const enable = useMutation({
    mutationFn: () => post<RecoveryCodes>('/api/auth/mfa/enable', { code }),
    onSuccess: (r) => { setSetup(null); setCodes(r.recoveryCodes); done() }, onError,
  })
  const regen = useMutation({
    mutationFn: () => post<RecoveryCodes>('/api/auth/mfa/recovery-codes', { code }),
    onSuccess: (r) => { setCodes(r.recoveryCodes); done() }, onError,
  })
  const disable = useMutation({
    mutationFn: () => post('/api/auth/mfa/disable', { password, code }),
    onSuccess: () => { setDisabling(false); done(); toast.success(t('security.disabled')) }, onError,
  })

  return (
    <Card className="max-w-xl p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck size={18} /> {t('security.mfa')}</h2>
        {q.data && <Badge tone={q.data.enabled ? 'success' : 'neutral'}>{q.data.enabled ? t('security.on') : t('security.off')}</Badge>}
      </div>
      {q.isLoading ? <Skeleton className="h-16 w-full" /> : q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : (
        <div className="grid gap-4 text-sm">
          {codes && (
            <div role="region" aria-label={t('security.recoveryTitle')} className="rounded-md border border-line bg-surface-2 p-3">
              <h3 className="font-semibold">{t('security.recoveryTitle')}</h3>
              <p className="mb-2 text-xs text-muted">{t('security.recoveryHint')}</p>
              <ul className="grid grid-cols-2 gap-1 font-mono">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
              <Button className="mt-3" size="sm" onClick={() => setCodes(null)}>{t('security.done')}</Button>
            </div>)}

          {!q.data?.enabled && !setup && <Button onClick={() => start.mutate()} loading={start.isPending}>{t('security.enable')}</Button>}

          {setup && (
            <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); enable.mutate() }}>
              <p>{t('security.setupHint')}</p>
              <QrCode value={setup.otpAuthUri} label={t('security2fa.qr.label')} />
              <p className="text-xs text-muted">{t('security2fa.qr.hint')}</p>
              <Field label={t('security.sharedKey')}>{(a) => <Input {...a} readOnly className="font-mono" value={setup.sharedKey} onFocus={(e) => e.target.select()} />}</Field>
              <Field label={t('login2.code')}>{(a) => <Input {...a} required autoComplete="one-time-code" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} />}</Field>
              <Button type="submit" loading={enable.isPending}>{t('security.confirm')}</Button>
            </form>)}

          {q.data?.enabled && (
            <>
              <p className="text-muted">{t('security.left')}: <b>{q.data.recoveryCodesLeft}</b></p>
              {!disabling ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="ghost" onClick={() => setDisabling(true)}>{t('security.disable')}</Button>
                </div>
              ) : (
                <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); disable.mutate() }}>
                  <Field label={t('security.password')}>{(a) => <Input {...a} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
                  <Field label={t('login2.code')}>{(a) => <Input {...a} required autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />}</Field>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" variant="danger" loading={disable.isPending}>{t('security.disable')}</Button>
                    <Button type="button" variant="secondary" disabled={!code} loading={regen.isPending} onClick={() => regen.mutate()}>{t('security.regen')}</Button>
                    <Button type="button" variant="ghost" onClick={() => setDisabling(false)}>{t('common.cancel')}</Button>
                  </div>
                </form>)}
            </>)}
        </div>)}
    </Card>
  )
}
