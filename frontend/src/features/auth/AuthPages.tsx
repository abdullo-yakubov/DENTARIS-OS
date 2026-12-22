import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { Button, Card, ErrorState, Field, Input, Logo, Skeleton } from '@/components/ui/primitives'
import { ApiError, get, post, resetCsrf } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { errorMessage, fieldErrors } from '@/lib/errors'
import type { SetupStatus } from '@/lib/types'

function Shell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-full place-items-center bg-gradient-to-br from-navy-950 via-navy-900 to-navy-700 p-4">
      <Card className="animate-fade-in w-full max-w-md p-7">
        <Logo className="mb-6 text-lg" />
        <h1 className="text-xl font-semibold">{title}</h1>
        {subtitle && <p className="mb-5 mt-1 text-sm text-muted">{subtitle}</p>}
        {children}
      </Card>
    </div>
  )
}

export function LoginPage() {
  const { t } = useTranslation()
  const { user, login, loginTwoFactor } = useAuth()
  const nav = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [challenge, setChallenge] = useState(false)
  const [useRecovery, setUseRecovery] = useState(false)
  const [second, setSecond] = useState('')
  const [busy, setBusy] = useState(false)
  const status = useQuery({ queryKey: ['setup-status'], queryFn: () => get<SetupStatus>('/api/setup/status') })
  const schema = z.object({ email: z.string().min(1, t('common.required')), password: z.string().min(1, t('common.required')) })
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) })

  if (user) return <Navigate to="/" replace />
  if (status.data && !status.data.initialized && status.data.canRegisterOrganization) return <Navigate to="/setup" replace />

  const onSubmit = handleSubmit(async (v) => {
    setError(null)
    try { const r = await login(v.email.trim(), v.password); if (r.requiresTwoFactor) setChallenge(true); else nav('/') } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? t('login.invalid') : e instanceof ApiError && e.status === 429 ? t('login.tooMany') : errorMessage(e, t))
    }
  })

  const onSecond = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setBusy(true)
    try { await loginTwoFactor(useRecovery ? { recoveryCode: second } : { code: second }); nav('/') } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? t('login2.invalid') : errorMessage(err, t))
    } finally { setBusy(false) }
  }

  if (challenge) {
    return (
      <Shell title={t('login2.title')} subtitle={t('login2.hint')}>
        <form onSubmit={(e) => void onSecond(e)} className="space-y-4">
          <Field label={useRecovery ? t('login2.recovery') : t('login2.code')}>
            {(a) => <Input {...a} autoFocus autoComplete="one-time-code" inputMode={useRecovery ? 'text' : 'numeric'} value={second} onChange={(e) => setSecond(e.target.value)} />}
          </Field>
          {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          <Button type="submit" className="w-full" loading={busy}>{t('login2.verify')}</Button>
          <button type="button" className="text-sm text-brand underline" onClick={() => { setUseRecovery(!useRecovery); setSecond(''); setError(null) }}>
            {useRecovery ? t('login2.useCode') : t('login2.useRecovery')}
          </button>
        </form>
      </Shell>
    )
  }

  return (
    <Shell title={t('login.title')} subtitle={t('app.tagline')}>
      {status.isError ? <ErrorState onRetry={() => void status.refetch()} /> : (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-4" noValidate>
          <Field label={t('login.email')} error={errors.email?.message}>{(a) => <Input type="email" autoComplete="username" autoFocus {...a} {...register('email')} />}</Field>
          <Field label={t('login.password')} error={errors.password?.message}>{(a) => <Input type="password" autoComplete="current-password" {...a} {...register('password')} />}</Field>
          {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          <Button type="submit" className="w-full" loading={isSubmitting}>{t('login.submit')}</Button>
        </form>
      )}
    </Shell>
  )
}

export function SetupPage() {
  const { t } = useTranslation()
  const { user, login } = useAuth()
  const nav = useNavigate()
  const [step, setStep] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const status = useQuery({ queryKey: ['setup-status'], queryFn: () => get<SetupStatus>('/api/setup/status') })

  const schema = z.object({
    organizationName: z.string().trim().min(2, t('common.required')),
    clinicName: z.string().trim().min(2, t('common.required')),
    adminFullName: z.string().trim().min(2, t('common.required')),
    adminEmail: z.string().trim().email(),
    adminPassword: z.string().min(12, t('setup.passwordHint')).regex(/[a-z]/, t('setup.passwordHint')).regex(/[A-Z]/, t('setup.passwordHint')).regex(/\d/, t('setup.passwordHint')),
  })
  type V = z.infer<typeof schema>
  const { register, handleSubmit, trigger, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<V>({ resolver: zodResolver(schema), mode: 'onTouched' })

  if (user) return <Navigate to="/" replace />
  if (status.isLoading) return <Shell title={t('setup.title')}><Skeleton className="h-40" /></Shell>
  if (status.isError) return <Shell title={t('setup.title')}><ErrorState onRetry={() => void status.refetch()} /></Shell>
  if (status.data && !status.data.canRegisterOrganization) {
    return <Shell title={status.data.initialized ? t('setup.alreadyInitialized') : t('setup.title')} subtitle={t('setup.closed')}><Button className="w-full" onClick={() => nav('/login')}>{t('login.submit')}</Button></Shell>
  }

  const onSubmit = handleSubmit(async (v) => {
    setError(null)
    try {
      await post('/api/setup/organization', { ...v, defaultLocale: 'ru' })
      resetCsrf()
      await login(v.adminEmail, v.adminPassword)
      nav('/')
    } catch (e) {
      for (const [k, m] of Object.entries(fieldErrors(e))) setFieldError(k as keyof V, { message: m })
      setError(errorMessage(e, t))
    }
  })

  return (
    <Shell title={t('setup.title')} subtitle={t('setup.subtitle')}>
      <ol className="mb-5 flex gap-2 text-xs font-medium" aria-label="steps">
        {[t('setup.step1'), t('setup.step2')].map((s, i) => (
          <li key={s} aria-current={step === i + 1 ? 'step' : undefined} className={`flex-1 rounded-full px-3 py-1.5 text-center ${step === i + 1 ? 'bg-brand text-brand-fg' : 'bg-surface-2 text-muted'}`}>{i + 1}. {s}</li>
        ))}
      </ol>
      <form onSubmit={(e) => void onSubmit(e)} className="space-y-4" noValidate>
        <div className={step === 1 ? 'space-y-4' : 'hidden'}>
          <Field label={t('setup.organization')} error={errors.organizationName?.message}>{(a) => <Input autoFocus {...a} {...register('organizationName')} />}</Field>
          <Field label={t('setup.clinic')} error={errors.clinicName?.message}>{(a) => <Input {...a} {...register('clinicName')} />}</Field>
          <Button type="button" className="w-full" onClick={async () => { if (await trigger(['organizationName', 'clinicName'])) setStep(2) }}>{t('common.next')}</Button>
        </div>
        <div className={step === 2 ? 'space-y-4' : 'hidden'}>
          <Field label={t('setup.fullName')} error={errors.adminFullName?.message}>{(a) => <Input autoComplete="name" {...a} {...register('adminFullName')} />}</Field>
          <Field label={t('setup.email')} error={errors.adminEmail?.message}>{(a) => <Input type="email" autoComplete="username" {...a} {...register('adminEmail')} />}</Field>
          <Field label={t('setup.password')} hint={t('setup.passwordHint')} error={errors.adminPassword?.message}>{(a) => <Input type="password" autoComplete="new-password" {...a} {...register('adminPassword')} />}</Field>
          {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => setStep(1)}>{t('common.back')}</Button>
            <Button type="submit" className="flex-1" loading={isSubmitting}>{t('setup.finish')}</Button>
          </div>
        </div>
      </form>
    </Shell>
  )
}
