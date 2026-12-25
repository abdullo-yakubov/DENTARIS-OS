import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { AlertTriangle, Check } from '@/components/icons'
import { Button, ErrorState, Field, Input, Skeleton } from '@/components/ui/primitives'
import { ApiError, get, post, resetCsrf } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { errorMessage, fieldErrors } from '@/lib/errors'
import type { SetupStatus } from '@/lib/types'
import { AuthShell } from './AuthShell'
import { PasswordInput } from './PasswordInput'

const control = 'h-12 text-base sm:text-sm'
const primary = 'h-12 w-full text-base'

function FormError({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-2.5 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
      <AlertTriangle size={18} className="mt-px shrink-0" />
      <span>{message}</span>
    </p>
  )
}

export function LoginPage() {
  const { t } = useTranslation()
  const { user, login, loginTwoFactor } = useAuth()
  const nav = useNavigate()
  // The error itself is kept, not its text, so that the message follows a language change.
  const [failure, setFailure] = useState<{ error: unknown } | null>(null)
  const [challenge, setChallenge] = useState(false)
  const [useRecovery, setUseRecovery] = useState(false)
  const [second, setSecond] = useState('')
  const [busy, setBusy] = useState(false)
  const status = useQuery({ queryKey: ['setup-status'], queryFn: () => get<SetupStatus>('/api/setup/status') })
  const schema = z.object({ email: z.string().min(1), password: z.string().min(1) })
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) })

  if (user) return <Navigate to="/" replace />
  if (status.data && !status.data.initialized && status.data.canRegisterOrganization) return <Navigate to="/setup" replace />

  const onSubmit = handleSubmit(async (v) => {
    setFailure(null)
    try { const r = await login(v.email.trim(), v.password); if (r.requiresTwoFactor) setChallenge(true); else nav('/') } catch (error) {
      setFailure({ error })
    }
  })

  const onSecond = async (e: FormEvent) => {
    e.preventDefault(); setFailure(null); setBusy(true)
    try { await loginTwoFactor(useRecovery ? { recoveryCode: second } : { code: second }); nav('/') } catch (error) {
      setFailure({ error })
    } finally { setBusy(false) }
  }

  const message = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) return t(challenge ? 'login2.invalid' : 'login.invalid')
    if (error instanceof ApiError && error.status === 429 && !challenge) return t('login.tooMany')
    return errorMessage(error, t)
  }

  if (challenge) {
    return (
      <AuthShell title={t('login2.title')} subtitle={t('login2.hint')}>
        <form onSubmit={(e) => void onSecond(e)} className="space-y-4">
          <Field label={useRecovery ? t('login2.recovery') : t('login2.code')}>
            {(a) => <Input {...a} autoFocus autoComplete="one-time-code" inputMode={useRecovery ? 'text' : 'numeric'} className="h-14 text-center text-2xl tracking-[0.3em] tabular-nums" value={second} onChange={(e) => setSecond(e.target.value)} />}
          </Field>
          {failure && <FormError message={message(failure.error)} />}
          <Button type="submit" className={primary} loading={busy}>{t('login2.verify')}</Button>
          <button type="button" className="min-h-11 text-sm text-brand underline underline-offset-4" onClick={() => { setUseRecovery(!useRecovery); setSecond(''); setFailure(null) }}>
            {useRecovery ? t('login2.useCode') : t('login2.useRecovery')}
          </button>
        </form>
      </AuthShell>
    )
  }

  return (
    <AuthShell title={t('login.title')} subtitle={t('auth.signInHint')}>
      {status.isError ? <ErrorState onRetry={() => void status.refetch()} /> : (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-4" noValidate>
          <Field label={t('login.email')} error={errors.email && t('common.required')}>{(a) => <Input type="email" autoComplete="username" autoFocus className={control} {...a} {...register('email')} />}</Field>
          <Field label={t('login.password')} error={errors.password && t('common.required')}>{(a) => <PasswordInput autoComplete="current-password" {...a} {...register('password')} />}</Field>
          {failure && <FormError message={message(failure.error)} />}
          <Button type="submit" className={primary} loading={isSubmitting}>{t('login.submit')}</Button>
        </form>
      )}
    </AuthShell>
  )
}

export function SetupPage() {
  const { t } = useTranslation()
  const { user, login } = useAuth()
  const nav = useNavigate()
  const [step, setStep] = useState(1)
  const [failure, setFailure] = useState<{ error: unknown } | null>(null)
  const status = useQuery({ queryKey: ['setup-status'], queryFn: () => get<SetupStatus>('/api/setup/status') })

  const schema = z.object({
    organizationName: z.string().trim().min(2, t('common.required')),
    clinicName: z.string().trim().min(2, t('common.required')),
    adminFullName: z.string().trim().min(2, t('common.required')),
    adminEmail: z.string().trim().email(),
    adminPassword: z.string().min(12, t('setup.passwordHint')).regex(/[a-z]/, t('setup.passwordHint')).regex(/[A-Z]/, t('setup.passwordHint')).regex(/\d/, t('setup.passwordHint')),
  })
  type V = z.infer<typeof schema>
  const { register, handleSubmit, trigger, setFocus, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<V>({ resolver: zodResolver(schema), mode: 'onTouched' })

  useEffect(() => { if (step === 2) setFocus('adminFullName') }, [step, setFocus])

  if (user) return <Navigate to="/" replace />
  if (status.isLoading) return <AuthShell title={t('setup.title')}><Skeleton className="h-40" /></AuthShell>
  if (status.isError) return <AuthShell title={t('setup.title')}><ErrorState onRetry={() => void status.refetch()} /></AuthShell>
  if (status.data && !status.data.canRegisterOrganization) {
    return <AuthShell title={status.data.initialized ? t('setup.alreadyInitialized') : t('setup.title')} subtitle={t('setup.closed')}><Button className={primary} onClick={() => nav('/login')}>{t('login.submit')}</Button></AuthShell>
  }

  const next = async () => { if (await trigger(['organizationName', 'clinicName'], { shouldFocus: true })) setStep(2) }

  const onSubmit = handleSubmit(async (v) => {
    setFailure(null)
    try {
      await post('/api/setup/organization', { ...v, defaultLocale: 'ru' })
      resetCsrf()
      await login(v.adminEmail, v.adminPassword)
      nav('/')
    } catch (error) {
      const fields = fieldErrors(error)
      for (const [k, m] of Object.entries(fields)) setFieldError(k as keyof V, { message: m })
      if (fields.organizationName || fields.clinicName) setStep(1)
      setFailure({ error })
    }
  })

  return (
    <AuthShell title={t('setup.title')} subtitle={t('setup.subtitle')}>
      <ol className="mb-6 grid grid-cols-2 gap-3 text-sm font-medium" aria-label={t('auth.steps')}>
        {[t('setup.step1'), t('setup.step2')].map((s, i) => (
          <li key={s} aria-current={step === i + 1 ? 'step' : undefined} className={`flex items-center gap-2 border-t-2 pt-3 ${step >= i + 1 ? 'border-brand' : 'border-line'} ${step === i + 1 ? 'text-fg' : 'text-muted'}`}>
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs ${step >= i + 1 ? 'bg-brand text-brand-fg' : 'bg-surface-2'}`}>{step > i + 1 ? <Check size={14} /> : i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      {/* Enter on the first step moves on instead of submitting the whole form. */}
      <form onSubmit={(e) => { if (step === 1) { e.preventDefault(); void next() } else void onSubmit(e) }} className="space-y-4" noValidate>
        {failure && step === 1 && <FormError message={errorMessage(failure.error, t)} />}
        <div className={step === 1 ? 'space-y-4' : 'hidden'}>
          <Field label={t('setup.organization')} error={errors.organizationName?.message}>{(a) => <Input autoFocus className={control} {...a} {...register('organizationName')} />}</Field>
          <Field label={t('setup.clinic')} error={errors.clinicName?.message}>{(a) => <Input className={control} {...a} {...register('clinicName')} />}</Field>
          <Button type="button" className={primary} onClick={() => void next()}>{t('common.next')}</Button>
        </div>
        <div className={step === 2 ? 'space-y-4' : 'hidden'}>
          <Field label={t('setup.fullName')} error={errors.adminFullName?.message}>{(a) => <Input autoComplete="name" className={control} {...a} {...register('adminFullName')} />}</Field>
          <Field label={t('setup.email')} error={errors.adminEmail?.message}>{(a) => <Input type="email" autoComplete="username" className={control} {...a} {...register('adminEmail')} />}</Field>
          <Field label={t('setup.password')} hint={t('setup.passwordHint')} error={errors.adminPassword?.message}>{(a) => <PasswordInput autoComplete="new-password" {...a} {...register('adminPassword')} />}</Field>
          {failure && step === 2 && <FormError message={errorMessage(failure.error, t)} />}
          <div className="flex gap-2">
            <Button type="button" variant="secondary" className="h-12" onClick={() => setStep(1)}>{t('common.back')}</Button>
            <Button type="submit" className="h-12 flex-1 text-base" loading={isSubmitting}>{t('setup.finish')}</Button>
          </div>
        </div>
      </form>
    </AuthShell>
  )
}
