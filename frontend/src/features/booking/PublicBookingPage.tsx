import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { z } from 'zod'
import { Logo } from '@/components/brand/Logo'
import { CalendarCheckIcon, ChevronLeft, Download } from '@/components/icons'
import { Button, Card, EmptyState, ErrorState, Field, Input, Skeleton, Textarea } from '@/components/ui/primitives'
import { LANGS, pickLanguage } from '@/i18n'
import { ApiError, get, post } from '@/lib/api'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { shortDay, shortMonth } from '@/components/clock/format'
import { intlLocale } from '@/lib/format'
import { addDays, diffDays, formatDateKey, formatDateTime, formatTime } from '../schedule/time'
import { downloadIcs } from './ics'
import type { PublicBookingInfo, PublicReceipt, PublicSlot } from './types'

const schema = z.object({
  lastName: z.string().trim().min(1, 'booking.public.required').max(100, 'booking.public.tooLong'),
  firstName: z.string().trim().min(1, 'booking.public.required').max(100, 'booking.public.tooLong'),
  phone: z.string().trim().max(30, 'booking.public.phoneInvalid')
    .refine((v) => /^[\d\s+()-]+$/.test(v) && /^(\D*\d){7,15}\D*$/.test(v), 'booking.public.phoneInvalid'),
  comment: z.string().trim().max(300, 'booking.public.tooLong'),
  consent: z.boolean().refine((v) => v, 'booking.public.consentRequired'),
  website: z.string(),
})
type FormValues = z.infer<typeof schema>

const choice = (active: boolean) => cn('min-h-11 rounded-lg border px-3 py-2 text-sm transition',
  active ? 'border-brand bg-brand/15 font-medium' : 'border-line bg-surface hover:bg-surface-2')

const dayLabel = (date: string, lang: string) => {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  return `${shortDay({ year, month, day }, intlOrTg(lang))} ${shortMonth({ year, month, day }, intlOrTg(lang))}`
}
const intlOrTg = (lang: string) => (lang.startsWith('tg') ? 'tg' : intlLocale(lang))

function Shell({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation()
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <main className="mx-auto flex w-full max-w-lg flex-col gap-4 px-4 py-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Logo size={36} />
          <div role="group" aria-label={t('booking.public.language')} className="flex gap-1">
            {LANGS.map((l) => (
              <button key={l.code} type="button" lang={l.code} aria-label={l.label} aria-pressed={i18n.language === l.code}
                className={cn(choice(i18n.language === l.code), 'min-w-11 uppercase')} onClick={() => void pickLanguage(l.code)}>{l.code}</button>
            ))}
          </div>
        </header>
        {children}
        <Link to="/learn" className="self-center text-sm text-muted underline">{t('education.link')}</Link>
      </main>
    </div>
  )
}

export function PublicBookingPage() {
  const { slug = '' } = useParams()
  const { t } = useTranslation()
  const info = useQuery({ queryKey: ['public-booking', slug], queryFn: () => get<PublicBookingInfo>(`/api/public/booking/${encodeURIComponent(slug)}`) })

  if (info.isError) {
    const missing = info.error instanceof ApiError && info.error.status === 404
    return (
      <Shell>
        <Card>
          {missing ? <EmptyState title={t('booking.public.notFound')} hint={t('booking.public.notFoundHint')} />
            : <ErrorState message={errorMessage(info.error, t)} onRetry={() => void info.refetch()} />}
        </Card>
      </Shell>
    )
  }
  if (!info.data) return <Shell><Skeleton className="h-16" /><Skeleton className="h-64" /></Shell>
  return <Shell><Wizard key={slug} slug={slug} info={info.data} /></Shell>
}

function Wizard({ slug, info }: { slug: string; info: PublicBookingInfo }) {
  const { t, i18n } = useTranslation()
  const qc = useQueryClient()
  const tz = info.timeZone
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [dentistId, setDentistId] = useState('')
  const [date, setDate] = useState(info.firstDate)
  const [slot, setSlot] = useState<PublicSlot | null>(null)
  const [notice, setNotice] = useState('')
  const [receipt, setReceipt] = useState<PublicReceipt | null>(null)

  const base = `/api/public/booking/${encodeURIComponent(slug)}`
  const slotsQuery = {
    queryKey: ['public-slots', slug, date, dentistId],
    queryFn: () => get<PublicSlot[]>(`${base}/slots?${new URLSearchParams({ date, ...(dentistId ? { dentistId } : {}) })}`),
  }
  const slots = useQuery({ ...slotsQuery, enabled: step === 2, staleTime: 0 })
  // With "any dentist" the same time can be free for several people: show it once.
  const times = [...new Map((slots.data ?? []).map((s) => [s.startsAt, s])).values()]
  const days = Array.from({ length: Math.max(0, diffDays(info.lastDate, info.firstDate)) + 1 }, (_, i) => addDays(info.firstDate, i))

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { lastName: '', firstName: '', phone: '', comment: '', consent: false, website: '' },
  })
  const { errors } = form.formState
  const message = (key?: string) => (key ? t(key, key) : undefined)

  const submit = useMutation({
    mutationFn: (v: FormValues) => post<PublicReceipt>(`${base}/requests`, {
      ...v, comment: v.comment || null, dentistId: slot?.dentistId, startsAt: slot?.startsAt,
    }),
    onSuccess: (r) => setReceipt(r),
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) {
        if (e.code === 'booking.too_many') { setNotice(errorMessage(e, t)); return }
        setNotice(t('booking.public.slotGone'))
        setSlot(null)
        setStep(2)
        void qc.invalidateQueries({ queryKey: ['public-slots', slug] })
        return
      }
      for (const [k, v] of Object.entries(fieldErrors(e))) {
        if (k in form.getValues()) form.setError(k as keyof FormValues, { message: v })
      }
      setNotice(errorMessage(e, t))
    },
  })

  const dentist = (id: string) => info.dentists.find((d) => d.id === id)?.name ?? ''
  const zone = <p className="text-xs text-muted">{t('booking.public.zone', { zone: tz })}</p>
  const back = (to: 1 | 2) => (
    <Button type="button" variant="ghost" className="min-h-11 self-start" onClick={() => { setNotice(''); setStep(to) }}>
      <ChevronLeft size={18} aria-hidden />{t('booking.public.back')}
    </Button>
  )

  if (receipt) {
    const when = formatDateTime(receipt.startsAt, tz, i18n.language)
    return (
      <Card className="animate-fade-in flex flex-col items-center gap-3 p-6 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-success/15 text-success"><CalendarCheckIcon size={28} aria-hidden /></span>
        <h1 role="status" className="text-xl font-semibold">{t('booking.public.sent')}</h1>
        <p className="font-medium tabular-nums">{when}</p>
        {zone}
        <p className="text-sm text-muted">{t('booking.public.reference')}</p>
        <p className="select-all font-mono text-2xl font-semibold tracking-widest">{receipt.reference}</p>
        <p className="text-sm">{t('booking.public.willCall')}</p>
        <Button className="min-h-11 w-full" onClick={() => downloadIcs({
          uid: receipt.reference, start: receipt.startsAt, durationMinutes: info.durationMinutes,
          title: t('booking.public.icsTitle', { clinic: info.clinicName }),
          description: t('booking.public.icsNote', { reference: receipt.reference }),
        })}><Download size={18} aria-hidden />{t('booking.public.addCalendar')}</Button>
        <Button variant="secondary" className="min-h-11 w-full" onClick={() => {
          form.reset(); setReceipt(null); setSlot(null); setNotice(''); setStep(1)
          void qc.invalidateQueries({ queryKey: ['public-slots', slug] })
        }}>{t('booking.public.another')}</Button>
      </Card>
    )
  }

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{info.clinicName}</h1>
        <p className="mt-1 text-sm text-muted">{t('booking.public.title')}</p>
        {info.message && <p className="mt-2 whitespace-pre-line text-sm">{info.message}</p>}
      </div>
      <p className="text-xs font-medium text-muted" aria-live="polite">{t('booking.public.step', { step })}</p>
      {notice && <p role="alert" className="rounded-lg border border-warning/40 bg-warning/15 p-3 text-sm">{notice}</p>}

      {step === 1 && (
        <Card className="animate-fade-in flex flex-col gap-2 p-4">
          <h2 className="font-semibold">{t('booking.public.chooseDentist')}</h2>
          {info.dentists.length === 0 ? <EmptyState title={t('booking.public.noDentists')} /> : (
            [{ id: '', name: t('booking.public.anyDentist'), specialization: null }, ...info.dentists].map((d) => (
              <button key={d.id} type="button" aria-pressed={dentistId === d.id} className={cn(choice(dentistId === d.id), 'text-left')}
                onClick={() => { setDentistId(d.id); setSlot(null); setNotice(''); setStep(2) }}>
                <span className="block font-medium">{d.name}</span>
                {d.specialization && <span className="block text-xs text-muted">{d.specialization}</span>}
              </button>
            ))
          )}
        </Card>
      )}

      {step === 2 && (
        <Card className="animate-fade-in flex min-w-0 flex-col gap-3 p-4">
          {back(1)}
          <h2 className="font-semibold">{t('booking.public.chooseTime')}</h2>
          {zone}
          <div role="group" aria-label={t('booking.public.date')} className="flex gap-2 overflow-x-auto pb-2">
            {days.map((d) => (
              <button key={d} type="button" aria-pressed={d === date} className={cn(choice(d === date), 'shrink-0 whitespace-nowrap')}
                aria-label={formatDateKey(d, i18n.language)} onClick={() => { setDate(d); setSlot(null); setNotice('') }}>{dayLabel(d, i18n.language)}</button>
            ))}
          </div>
          {slots.isError ? <ErrorState message={errorMessage(slots.error, t)} onRetry={() => void slots.refetch()} />
            : slots.isPending ? <Skeleton className="h-32" />
            : times.length === 0 ? <EmptyState title={t('booking.public.noSlots')} hint={t('booking.public.noSlotsHint')} />
            : (
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {times.map((s) => (
                  <li key={s.startsAt}>
                    <button type="button" aria-pressed={slot?.startsAt === s.startsAt} className={cn(choice(slot?.startsAt === s.startsAt), 'w-full tabular-nums')}
                      onClick={() => { setSlot(s); setNotice(''); setStep(3) }}>{formatTime(s.startsAt, tz, i18n.language)}</button>
                  </li>
                ))}
              </ul>
            )}
        </Card>
      )}

      {step === 3 && slot && (
        <Card className="animate-fade-in flex flex-col gap-3 p-4">
          {back(2)}
          <h2 className="font-semibold">{t('booking.public.contacts')}</h2>
          <p className="rounded-lg bg-surface-2 p-3 text-sm">
            <span className="block font-medium tabular-nums">{formatDateTime(slot.startsAt, tz, i18n.language)}</span>
            <span className="block">{dentist(slot.dentistId)}</span>
          </p>
          {zone}
          <form noValidate className="flex flex-col gap-3" onSubmit={(e) => void form.handleSubmit((v) => { setNotice(''); submit.mutate(v) })(e)}>
            <Field label={t('booking.public.lastName')} error={message(errors.lastName?.message)}>
              {(a) => <Input {...a} className="h-11 text-base" autoComplete="family-name" {...form.register('lastName')} />}
            </Field>
            <Field label={t('booking.public.firstName')} error={message(errors.firstName?.message)}>
              {(a) => <Input {...a} className="h-11 text-base" autoComplete="given-name" {...form.register('firstName')} />}
            </Field>
            <Field label={t('booking.public.phone')} error={message(errors.phone?.message)}>
              {(a) => <Input {...a} className="h-11 text-base" type="tel" inputMode="tel" autoComplete="tel" {...form.register('phone')} />}
            </Field>
            <Field label={t('booking.public.comment')} hint={t('booking.public.commentHint')} error={message(errors.comment?.message)}>
              {(a) => <Textarea {...a} className="text-base" maxLength={300} {...form.register('comment')} />}
            </Field>
            {/* Honeypot: people never see or reach it, form-filling bots do. */}
            <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <input type="text" tabIndex={-1} autoComplete="off" {...form.register('website')} />
            </div>
            <div>
              <label className="flex min-h-11 items-start gap-3 text-sm">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-brand)]" aria-invalid={!!errors.consent} {...form.register('consent')} />
                <span>{t('booking.public.consent')}</span>
              </label>
              {errors.consent && <p role="alert" className="mt-1 text-xs text-danger">{message(errors.consent.message)}</p>}
            </div>
            <p className="text-xs text-muted">{t('booking.public.willCall')}</p>
            <Button type="submit" className="min-h-11" loading={submit.isPending}>{t('booking.public.send')}</Button>
          </form>
        </Card>
      )}
    </>
  )
}
