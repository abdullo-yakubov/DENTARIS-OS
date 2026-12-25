import { HoldNotice } from '@/features/booking/HoldNotice'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Modal } from '@/components/ui/dialog'
import { Button, Field, Input, Select } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { ApiError, get, post } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { Dentist, Patient } from '@/lib/types'
import { emptyToNull, fullName } from '@/lib/utils'
import { PatientPicker } from './PatientPicker'
import { invalidateSchedule, type MoveInput } from './queries'
import { SlotPicker } from './SlotPicker'
import { durationMinutes, parseHHMM, toHHMM, zonedParts, zonedToUtc } from './time'
import type { ChairLoad, FreeSlot, OpenSlot, Visit } from './types'

export interface VisitDraft { date: string; time: string; dentistId: string; chairId: string; patientId: string }

/** Create a visit, or move one (the keyboard equivalent of dragging) when `visit` is given. Mount only while open. */
export function VisitDialog({ visit, draft, dentists, chairs, slotMinutes, timeZone, shownDate, onMove, moving, onCandidates, onClose }: {
  visit: Visit | null; draft: VisitDraft; dentists: Dentist[]; chairs: ChairLoad[]; slotMinutes: number; timeZone: string; shownDate: string
  onMove: (input: MoveInput, callbacks: { onSuccess: () => void; onError: (e: unknown) => void }) => void; moving: boolean
  onCandidates: (slot: OpenSlot) => void; onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const req = t('common.required')
  const [pickedName, setPickedName] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const schema = z.object({
    patientId: z.string().min(1, req), dentistId: z.string(), chairId: z.string(), date: z.string().min(1, req), time: z.string().min(1, req),
    duration: z.coerce.number().int().min(5).max(480), reason: z.string().max(500),
  })
  type In = z.input<typeof schema>
  const at = visit ? zonedParts(visit.startsAt, timeZone) : null
  const { register, handleSubmit, setValue, setError, watch, formState: { errors } } = useForm<In, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: visit && at
      ? { patientId: visit.patientId, dentistId: visit.dentistId, chairId: visit.chairId ?? '', date: at.date, time: toHHMM(at.minutes), duration: durationMinutes(visit.startsAt, visit.endsAt), reason: visit.reason ?? '' }
      : { patientId: draft.patientId, dentistId: draft.dentistId, chairId: draft.chairId, date: draft.date, time: draft.time, duration: slotMinutes, reason: '' },
  })
  const [patientId, chosenDentist, chairId, date, time, duration] = watch(['patientId', 'dentistId', 'chairId', 'date', 'time', 'duration'])
  const dentistId = chosenDentist || (dentists.length === 1 ? dentists[0]!.id : '')
  const preset = useQuery({ queryKey: ['patient', draft.patientId], enabled: !visit && !!draft.patientId, queryFn: () => get<Patient>(`/api/patients/${draft.patientId}`) })
  const patientName = pickedName || (preset.data?.id === patientId ? fullName(preset.data) : '')

  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.status === 409) setFormError(t(visit ? 'planner.moveConflict' : 'planner.conflict'))
    else setFormError(errorMessage(e, t))
  }
  const create = useMutation({
    mutationFn: (body: object) => post('/api/appointments', body),
    onSuccess: () => { toast.success(t('schedule.created_ok')); invalidateSchedule(qc); onClose() },
    onError: (e) => { fail(e); invalidateSchedule(qc) },
  })

  const submit = handleSubmit((v) => {
    setFormError(null)
    const dentist = v.dentistId || dentistId
    if (!dentist) { setError('dentistId', { message: req }); return }
    const startsAt = zonedToUtc(v.date, parseHHMM(v.time), timeZone)
    if (!visit) {
      create.mutate({ patientId: v.patientId, dentistId: dentist, startsAt, durationMinutes: v.duration, reason: emptyToNull(v.reason), chairId: v.chairId || null })
      return
    }
    onMove({
      id: visit.id, fromDate: shownDate, toDate: v.date, startsAt, durationMinutes: v.duration, dentistId: dentist,
      dentistName: dentists.find((d) => d.id === dentist)?.fullName ?? visit.dentistName,
      chairId: v.chairId || null, chairName: chairs.find((c) => c.chairId === v.chairId)?.name ?? null,
    }, { onSuccess: onClose, onError: fail })
  })

  const pick = (s: FreeSlot) => {
    const p = zonedParts(s.startsAt, timeZone)
    setValue('dentistId', s.dentistId, { shouldValidate: true })
    setValue('date', p.date)
    setValue('time', toHHMM(p.minutes))
    setFormError(null)
  }
  const minutes = Number(duration)
  const chosen = dentistId && date && time && minutes >= 5 && minutes <= 480
    ? { dentistId, startsAt: zonedToUtc(date, parseHHMM(time), timeZone), durationMinutes: minutes, chairId: chairId || null }
    : null
  const offer = visit ? null : chosen

  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t(visit ? 'planner.moveTitle' : 'schedule.add')}>
      {dentists.length === 0 && <p className="mb-3 rounded-lg bg-warning/10 p-3 text-sm text-warning">{t('schedule.noDentists')}</p>}
      <form className="grid gap-4 sm:grid-cols-2" noValidate onSubmit={(e) => void submit(e)}>
        <div className="sm:col-span-2">
          <input type="hidden" {...register('patientId')} />
          {visit ? <p className="font-medium">{visit.patientName}</p> : (
            <PatientPicker selectedId={String(patientId)} selectedName={patientName} error={errors.patientId?.message}
              onPick={(p) => { setValue('patientId', p.id, { shouldValidate: true }); setPickedName(fullName(p)) }} />
          )}
        </div>
        <Field label={t('schedule.dentist')} error={errors.dentistId?.message}>{(a) => (
          <Select {...a} {...register('dentistId')} value={dentistId} onChange={(e) => setValue('dentistId', e.target.value, { shouldValidate: true })}>
            <option value="" />{dentists.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </Select>
        )}</Field>
        <Field label={t('planner.chair')}>{(a) => (
          <Select {...a} {...register('chairId')} value={chairId} onChange={(e) => setValue('chairId', e.target.value)}>
            <option value="">{t('planner.noChair')}</option>{chairs.map((c) => <option key={c.chairId} value={c.chairId}>{c.name}</option>)}
          </Select>
        )}</Field>
        <Field label={t('schedule.day')} error={errors.date?.message}>{(a) => <Input type="date" {...a} {...register('date')} />}</Field>
        <Field label={t('schedule.start')} error={errors.time?.message}>{(a) => <Input type="time" {...a} {...register('time')} />}</Field>
        <Field label={t('schedule.duration')} error={errors.duration?.message}>{(a) => <Input type="number" min={5} max={480} step={5} {...a} {...register('duration')} />}</Field>
        {!visit && <Field label={t('schedule.reason')} error={errors.reason?.message}>{(a) => <Input {...a} maxLength={500} {...register('reason')} />}</Field>}
        <div className="sm:col-span-2"><SlotPicker from={date} duration={minutes} dentistId={dentistId} timeZone={timeZone} onPick={pick} /></div>
        {chosen && <div className="empty:hidden sm:col-span-2"><HoldNotice dentistId={chosen.dentistId} startsAt={chosen.startsAt} durationMinutes={chosen.durationMinutes} timeZone={timeZone} /></div>}
        {formError && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger sm:col-span-2">{formError}</p>}
        <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
          {offer && Date.parse(offer.startsAt) > Date.now() && <Button type="button" variant="ghost" className="mr-auto min-h-11" onClick={() => onCandidates(offer)}>{t('planner.who')}</Button>}
          <Button type="button" variant="secondary" className="min-h-11" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" className="min-h-11" loading={create.isPending || moving}>{t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  )
}
