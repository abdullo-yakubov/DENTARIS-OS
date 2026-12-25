import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { CopyIcon } from '@/components/icons'
import { Button, Card, ErrorState, Field, Input, Skeleton, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { ApiError, get, put } from '@/lib/api'
import { errorMessage, fieldErrors } from '@/lib/errors'
import type { BookingSettings } from './types'

const range = (min: number, max: number) => z.number('booking.settings.number').int('booking.settings.number').min(min, 'booking.settings.number').max(max, 'booking.settings.number')
const schema = z.object({
  enabled: z.boolean(),
  slug: z.string().trim().min(1, 'booking.settings.slugInvalid').max(60, 'booking.settings.slugInvalid'),
  durationMinutes: range(10, 240),
  horizonDays: range(1, 60),
  leadHours: range(0, 168),
  holdMinutes: range(0, 1440),
  message: z.string().max(500, 'booking.settings.messageLong'),
})
type FormValues = z.infer<typeof schema>
const KEY = ['booking', 'settings']

export function BookingSettingsPanel() {
  const { t } = useTranslation()
  const q = useQuery({ queryKey: KEY, queryFn: () => get<BookingSettings>('/api/booking/settings') })
  return (
    <Card className="mt-8 p-4 sm:p-6">
      <h2 className="mb-4 text-lg font-semibold">{t('booking.settings.title')}</h2>
      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data ? <Skeleton className="h-48" />
        : <SettingsForm key={q.data.version} data={q.data} />}
    </Card>
  )
}

function SettingsForm({ data }: { data: BookingSettings }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { ...data, message: data.message ?? '' } })
  const { errors } = form.formState
  const message = (key?: string) => (key ? t(key, key) : undefined)
  const link = `${location.origin}/book/${data.slug}`
  // Version 0 is a suggested draft: the address does not exist until it is saved.
  const saved = data.version !== 0

  const m = useMutation({
    mutationFn: (v: FormValues) => put<BookingSettings>('/api/booking/settings', { ...v, message: v.message.trim() || null, version: data.version }),
    onSuccess: (s) => { toast.success(t('booking.settings.saved')); qc.setQueryData(KEY, s) },
    onError: (e) => {
      for (const [k, v] of Object.entries(fieldErrors(e))) {
        if (k in form.getValues()) form.setError(k as keyof FormValues, { message: v })
      }
      if (e instanceof ApiError && e.status === 409) {
        toast.error(errorMessage(e, t))
        if (e.code === 'booking.settings_changed') void qc.invalidateQueries({ queryKey: KEY })
      } else toast.error(errorMessage(e, t))
    },
  })

  const copy = () => navigator.clipboard.writeText(link).then(
    () => toast.success(t('booking.settings.copied')),
    () => toast.error(t('booking.settings.copyFailed')),
  )

  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => void form.handleSubmit((v) => m.mutate(v))(e)}>
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input type="checkbox" className="h-5 w-5" {...form.register('enabled')} />
        {t('booking.settings.enabled')}
      </label>
      <Field label={t('booking.settings.slug')} hint={t('booking.settings.slugHint')} error={message(errors.slug?.message)}>
        {(a) => <Input {...a} className="h-11" autoCapitalize="none" spellCheck={false} {...form.register('slug')} />}
      </Field>
      {saved && (
        <div className="rounded-lg bg-surface-2 p-3">
          <p className="break-all text-sm">{link}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" variant="secondary" className="min-h-11" onClick={() => void copy()}><CopyIcon size={16} aria-hidden />{t('booking.settings.copy')}</Button>
            {data.enabled && <Button asChild variant="ghost" className="min-h-11"><a href={link} target="_blank" rel="noreferrer">{t('booking.settings.preview')}</a></Button>}
          </div>
          {!data.enabled && <p className="mt-2 text-xs text-muted">{t('booking.settings.disabledHint')}</p>}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('booking.settings.duration')} error={message(errors.durationMinutes?.message)}>
          {(a) => <Input {...a} className="h-11" type="number" min={10} max={240} step={5} {...form.register('durationMinutes', { valueAsNumber: true })} />}
        </Field>
        <Field label={t('booking.settings.horizon')} error={message(errors.horizonDays?.message)}>
          {(a) => <Input {...a} className="h-11" type="number" min={1} max={60} {...form.register('horizonDays', { valueAsNumber: true })} />}
        </Field>
        <Field label={t('booking.settings.lead')} error={message(errors.leadHours?.message)}>
          {(a) => <Input {...a} className="h-11" type="number" min={0} max={168} {...form.register('leadHours', { valueAsNumber: true })} />}
        </Field>
        <Field label={t('booking.settings.hold')} hint={t('booking.settings.holdHint')} error={message(errors.holdMinutes?.message)}>
          {(a) => <Input {...a} className="h-11" type="number" min={0} max={1440} step={15} {...form.register('holdMinutes', { valueAsNumber: true })} />}
        </Field>
      </div>
      <Field label={t('booking.settings.message')} hint={t('booking.settings.messageHint')} error={message(errors.message?.message)}>
        {(a) => <Textarea {...a} maxLength={500} {...form.register('message')} />}
      </Field>
      <Button type="submit" className="min-h-11 justify-self-start" loading={m.isPending}>{t('common.save')}</Button>
    </form>
  )
}
