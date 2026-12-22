import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { Modal } from '@/components/ui/dialog'
import { Button, Field, Input, Select, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { post, put } from '@/lib/api'
import { errorMessage, fieldErrors } from '@/lib/errors'
import type { CreatePatientResult, DuplicateCandidate, Patient, PatientInput } from '@/lib/types'
import { emptyToNull } from '@/lib/utils'

export function PatientFormDialog({ open, onOpenChange, patient }: { open: boolean; onOpenChange: (o: boolean) => void; patient?: Patient }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const toast = useToast()
  const [dups, setDups] = useState<DuplicateCandidate[] | null>(null)
  const req = t('common.required')
  const schema = z.object({
    lastName: z.string().trim().min(1, req).max(100), firstName: z.string().trim().min(1, req).max(100),
    middleName: z.string().max(100).optional(), birthDate: z.string().optional(), sex: z.string().optional(),
    phone: z.string().max(40).optional(), email: z.string().max(200).refine((v) => !v || /^\S+@\S+\.\S+$/.test(v), 'Email').optional(),
    address: z.string().max(300).optional(), note: z.string().max(2000).optional(),
  })
  type V = z.infer<typeof schema>
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<V>({
    resolver: zodResolver(schema),
    values: patient ? { lastName: patient.lastName, firstName: patient.firstName, middleName: patient.middleName ?? '', birthDate: patient.birthDate ?? '', sex: patient.sex === 'Unknown' ? '' : patient.sex, phone: patient.phone ?? '', email: patient.email ?? '', address: patient.address ?? '', note: patient.note ?? '' } : undefined,
  })

  const m = useMutation({
    mutationFn: async (v: V) => {
      const body: PatientInput = {
        lastName: v.lastName.trim(), firstName: v.firstName.trim(), middleName: emptyToNull(v.middleName), birthDate: emptyToNull(v.birthDate),
        sex: emptyToNull(v.sex), phone: emptyToNull(v.phone), email: emptyToNull(v.email), address: emptyToNull(v.address), note: emptyToNull(v.note),
      }
      return patient ? { patient: await put<Patient>(`/api/patients/${patient.id}`, body), possibleDuplicates: [] } : post<CreatePatientResult>('/api/patients', body)
    },
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['patients'] }); void qc.invalidateQueries({ queryKey: ['patient'] }); void qc.invalidateQueries({ queryKey: ['patients-count'] })
      toast.success(t('patients.created_ok'))
      if (r.possibleDuplicates.length) setDups(r.possibleDuplicates)
      else { reset(); onOpenChange(false) }
    },
    onError: (e) => {
      const fe = fieldErrors(e)
      for (const [k, msg] of Object.entries(fe)) setError(k as keyof V, { message: msg })
      if (!Object.keys(fe).length) toast.error(errorMessage(e, t))
    },
  })

  const close = (o: boolean) => { if (!o) { setDups(null); reset() } onOpenChange(o) }

  return (
    <Modal open={open} onOpenChange={close} title={patient ? t('patients.edit') : t('patients.add')}>
      {dups ? (
        <div className="space-y-4">
          <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">{t('patients.duplicatesHint')}</p>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {dups.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span><span className="font-medium">{d.fullName}</span><span className="block text-xs text-muted">№ {d.number} · {d.birthDate ?? '—'} · {d.phone ?? '—'}</span></span>
                <Button asChild size="sm" variant="secondary"><Link to={`/patients/${d.id}`} onClick={() => close(false)}>{t('patients.open')}</Link></Button>
              </li>
            ))}
          </ul>
          <Button className="w-full" onClick={() => close(false)}>{t('common.close')}</Button>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit((v) => m.mutate(v))(e)} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Field label={t('patients.lastName')} error={errors.lastName?.message}>{(a) => <Input autoFocus autoComplete="off" {...a} {...register('lastName')} />}</Field>
          <Field label={t('patients.firstName')} error={errors.firstName?.message}>{(a) => <Input autoComplete="off" {...a} {...register('firstName')} />}</Field>
          <Field label={t('patients.middleName')} error={errors.middleName?.message}>{(a) => <Input autoComplete="off" {...a} {...register('middleName')} />}</Field>
          <Field label={t('patients.birthDate')} error={errors.birthDate?.message}>{(a) => <Input type="date" max={new Date().toISOString().slice(0, 10)} {...a} {...register('birthDate')} />}</Field>
          <Field label={t('patients.sex')} error={errors.sex?.message}>{(a) => (
            <Select {...a} {...register('sex')}><option value="">{t('patients.unknown')}</option><option value="Male">{t('patients.male')}</option><option value="Female">{t('patients.female')}</option><option value="Other">{t('patients.other')}</option></Select>
          )}</Field>
          <Field label={t('patients.phone')} error={errors.phone?.message}>{(a) => <Input type="tel" autoComplete="off" placeholder="+992 …" {...a} {...register('phone')} />}</Field>
          <div className="sm:col-span-2"><Field label={t('patients.email')} error={errors.email?.message}>{(a) => <Input type="email" autoComplete="off" {...a} {...register('email')} />}</Field></div>
          <div className="sm:col-span-2"><Field label={t('patients.address')} error={errors.address?.message}>{(a) => <Input autoComplete="off" {...a} {...register('address')} />}</Field></div>
          <div className="sm:col-span-2"><Field label={t('patients.note')} error={errors.note?.message}>{(a) => <Textarea {...a} {...register('note')} />}</Field></div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="secondary" onClick={() => close(false)}>{t('common.cancel')}</Button>
            <Button type="submit" loading={m.isPending}>{t('common.save')}</Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
