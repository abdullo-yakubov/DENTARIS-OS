import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarCheckIcon, Monitor, Moon, Sun } from '@/components/icons'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { Button, Card, ErrorState, Field, Input, PageHeader, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { LANGS } from '@/i18n'
import { get, put } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { useTheme, type ThemeMode } from '@/lib/theme'
import type { ClinicSettings } from '@/lib/types'
import { cn, emptyToNull } from '@/lib/utils'
import { MfaPolicySection } from '../auth/MfaPolicySection'
import { BoardSettingsSection } from '../queue/BoardSettingsSection'
import { Facilities } from './Facilities'

const CURRENCIES = ['TJS', 'RUB', 'USD', 'EUR', 'UZS', 'KZT']

export function SettingsPage() {
  const { t } = useTranslation()
  const { can } = useAuth()
  const q = useQuery({ queryKey: ['clinic-settings'], queryFn: () => get<ClinicSettings>('/api/clinic') })
  return (
    <div>
      <PageHeader title={t('settings.title')} />
      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : q.data ? <SettingsForm s={q.data} /> : <Skeleton className="h-96" />}
      <BookingCard />
      <Facilities />
      {can(P.clinicManage) && <BoardSettingsSection />}
      <MfaPolicySection />
      <Appearance />
    </div>
  )
}

function BookingCard() {
  const { t } = useTranslation()
  const { can } = useAuth()
  if (!can(P.clinicManage)) return null
  return (
    <Card className="mb-6 flex flex-wrap items-center justify-between gap-3 p-5">
      <div className="flex min-w-0 items-start gap-3">
        <CalendarCheckIcon size={22} className="mt-0.5 shrink-0 text-brand" aria-hidden />
        <div>
          <h2 className="font-semibold">{t('shell.bookingCard.title')}</h2>
          <p className="text-sm text-muted">{t('shell.bookingCard.text')}</p>
        </div>
      </div>
      <Button asChild variant="secondary" className="h-11"><Link to="/booking">{t('shell.bookingCard.open')}</Link></Button>
    </Card>
  )
}

function SettingsForm({ s }: { s: ClinicSettings }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const toast = useToast()
  const req = t('common.required')
  const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, req)
  const schema = z.object({
    organizationName: z.string().trim().min(1, req).max(200), clinicName: z.string().trim().min(1, req).max(200),
    address: z.string().max(300).optional(), phone: z.string().max(40).optional(), email: z.string().max(200).optional(),
    currencyCode: z.string().length(3), defaultLocale: z.string().min(2), timeZoneId: z.string().min(1, req),
    workdayStart: hhmm, workdayEnd: hhmm, slotMinutes: z.coerce.number().int().min(5).max(120),
  })
  type In = z.input<typeof schema>
  const { register, handleSubmit, setError, formState: { errors, isDirty } } = useForm<In, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { ...s, address: s.address ?? '', phone: s.phone ?? '', email: s.email ?? '', workdayStart: s.workdayStart.slice(0, 5), workdayEnd: s.workdayEnd.slice(0, 5) },
  })
  const m = useMutation({
    mutationFn: (v: z.output<typeof schema>) => put<ClinicSettings>('/api/clinic', { ...v, address: emptyToNull(v.address), phone: emptyToNull(v.phone), email: emptyToNull(v.email) }),
    onSuccess: (r) => { qc.setQueryData(['clinic-settings'], r); toast.success(t('common.saved')) },
    onError: (e) => {
      const fe = fieldErrors(e)
      for (const [k, msg] of Object.entries(fe)) setError(k as keyof In, { message: msg })
      if (!Object.keys(fe).length) toast.error(errorMessage(e, t))
    },
  })
  return (
    <Card className="mb-6 p-5">
      <form className="grid gap-4 md:grid-cols-2" noValidate onSubmit={(e) => void handleSubmit((v) => m.mutate(v))(e)}>
        <Field label={t('settings.orgName')} error={errors.organizationName?.message}>{(a) => <Input {...a} {...register('organizationName')} />}</Field>
        <Field label={t('settings.clinicName')} error={errors.clinicName?.message}>{(a) => <Input {...a} {...register('clinicName')} />}</Field>
        <Field label={t('settings.address')} error={errors.address?.message}>{(a) => <Input {...a} {...register('address')} />}</Field>
        <Field label={t('settings.phone')} error={errors.phone?.message}>{(a) => <Input type="tel" {...a} {...register('phone')} />}</Field>
        <Field label={t('settings.email')} error={errors.email?.message}>{(a) => <Input type="email" {...a} {...register('email')} />}</Field>
        <Field label={t('settings.currency')} error={errors.currencyCode?.message}>{(a) => <Select {...a} {...register('currencyCode')}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
        <Field label={t('settings.locale')} error={errors.defaultLocale?.message}>{(a) => <Select {...a} {...register('defaultLocale')}>{LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</Select>}</Field>
        <Field label={t('settings.timeZone')} error={errors.timeZoneId?.message}>{(a) => <Input {...a} {...register('timeZoneId')} />}</Field>
        <Field label={t('settings.workdayStart')} error={errors.workdayStart?.message}>{(a) => <Input type="time" {...a} {...register('workdayStart')} />}</Field>
        <Field label={t('settings.workdayEnd')} error={errors.workdayEnd?.message}>{(a) => <Input type="time" {...a} {...register('workdayEnd')} />}</Field>
        <Field label={t('settings.slot')} error={errors.slotMinutes?.message}>{(a) => <Input type="number" min={5} max={120} step={5} {...a} {...register('slotMinutes')} />}</Field>
        <div className="flex items-end justify-end md:col-span-2"><Button type="submit" disabled={!isDirty} loading={m.isPending}>{t('common.save')}</Button></div>
      </form>
    </Card>
  )
}

function Appearance() {
  const { t } = useTranslation()
  const { mode, setMode } = useTheme()
  const opts: { m: ThemeMode; icon: typeof Sun; label: string }[] = [
    { m: 'light', icon: Sun, label: t('common.light') }, { m: 'dark', icon: Moon, label: t('common.dark') }, { m: 'system', icon: Monitor, label: t('common.system') },
  ]
  return (
    <Card className="p-5">
      <h2 className="mb-3 font-semibold">{t('settings.appearance')}</h2>
      <div role="radiogroup" aria-label={t('common.theme')} className="flex flex-wrap gap-2">
        {opts.map(({ m, icon: Icon, label }) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
            className={cn('flex items-center gap-2 rounded-lg border px-4 py-2 text-sm transition', mode === m ? 'border-accent bg-accent/10 text-accent' : 'border-line hover:bg-surface-2')}>
            <Icon size={16} aria-hidden /> {label}
          </button>
        ))}
      </div>
    </Card>
  )
}
