import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Check } from '@/components/icons'
import { Modal } from '@/components/ui/dialog'
import { Button, Field, Input, Select, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { isLanguage, LANGS, pickLanguage } from '@/i18n'
import { put } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { cn, emptyToNull } from '@/lib/utils'
import { AVATAR_CLASS, PROFILE_COLORS, toColor, type Profile } from './types'

const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10)

export function ProfileForm({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const { refresh } = useAuth()
  const today = localToday()
  const text = (max: number) => z.string().trim().max(max, t('profile.tooLong', { max }))
  const schema = z.object({
    fullName: text(200).min(1, t('common.required')),
    jobTitle: text(100), specialization: text(100), bio: text(1000),
    phone: text(40).refine((v) => !v || (/^\+?[0-9 ().-]+$/.test(v) && v.replace(/\D/g, '').length >= 3), t('profile.badPhone')),
    color: z.enum(PROFILE_COLORS),
    language: z.string(),
    workingSince: z.string().refine((v) => !v || (v >= '1950-01-01' && v <= today), t('profile.badDate')),
  })
  type V = z.infer<typeof schema>
  const { register, handleSubmit, setError, watch, formState: { errors } } = useForm<V>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: profile.fullName, jobTitle: profile.jobTitle ?? '', specialization: profile.specialization ?? '',
      phone: profile.phone ?? '', bio: profile.bio ?? '', color: toColor(profile.color),
      language: profile.language ?? '', workingSince: profile.workingSince ?? '',
    },
  })
  const color = watch('color')
  const m = useMutation({
    mutationFn: (v: V) => put<Profile>('/api/profile', {
      fullName: v.fullName, jobTitle: emptyToNull(v.jobTitle), specialization: emptyToNull(v.specialization),
      phone: emptyToNull(v.phone), bio: emptyToNull(v.bio), color: v.color,
      language: emptyToNull(v.language), workingSince: emptyToNull(v.workingSince),
    }),
    onSuccess: async (r) => {
      qc.setQueryData(['profile', 'me'], r)
      void refresh() // the header shows the name
      void qc.invalidateQueries({ queryKey: ['users'] })
      if (isLanguage(r.language)) await pickLanguage(r.language)
      toast.success(i18n.t('common.saved'))
      onClose()
    },
    onError: (e) => {
      const fe = fieldErrors(e)
      for (const [k, msg] of Object.entries(fe)) setError(k as keyof V, { message: msg })
      if (!Object.keys(fe).length) toast.error(errorMessage(e, t))
    },
  })
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('profile.edit')}>
      <form className="space-y-4" noValidate onSubmit={(e) => void handleSubmit((v) => m.mutate(v))(e)}>
        <Field label={t('users.fullName')} error={errors.fullName?.message}>{(a) => <Input autoComplete="name" {...a} {...register('fullName')} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('profile.jobTitle')} error={errors.jobTitle?.message}>{(a) => <Input {...a} {...register('jobTitle')} />}</Field>
          <Field label={t('profile.specialization')} error={errors.specialization?.message}>{(a) => <Input {...a} {...register('specialization')} />}</Field>
          <Field label={t('profile.phone')} error={errors.phone?.message}>{(a) => <Input type="tel" autoComplete="tel" {...a} {...register('phone')} />}</Field>
          <Field label={t('profile.workingSince')} error={errors.workingSince?.message}>{(a) => <Input type="date" min="1950-01-01" max={today} {...a} {...register('workingSince')} />}</Field>
        </div>
        <Field label={t('profile.about')} error={errors.bio?.message}>{(a) => <Textarea rows={4} {...a} {...register('bio')} />}</Field>
        <Field label={t('profile.language')} hint={t('profile.languageHint')} error={errors.language?.message}>
          {(a) => <Select {...a} {...register('language')}><option value="">{t('profile.notSet')}</option>{LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</Select>}
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">{t('profile.color')}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PROFILE_COLORS.map((c) => (
              <label key={c} className={cn('flex h-11 cursor-pointer items-center gap-2 rounded-lg border px-2 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2', color === c ? 'border-brand bg-surface-2' : 'border-line')}>
                <input type="radio" value={c} className="sr-only" {...register('color')} />
                <span aria-hidden className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-full text-white', AVATAR_CLASS[c])}>{color === c && <Check size={14} />}</span>
                {t(`profile.colors.${c}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" className="h-11" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" className="h-11" loading={m.isPending}>{t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  )
}
