import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ui/dialog'
import { Button, Field, Input, Select } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { ApiError, post } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { Dentist } from '@/lib/types'
import { invalidateSchedule } from '../schedule/queries'
import { SlotPicker } from '../schedule/SlotPicker'
import { parseHHMM, toHHMM, todayKey, zonedParts, zonedToUtc } from '../schedule/time'
import type { WaitItem } from './types'

/** Find a time for a waiting patient and book it. Mount only while open. */
export function BookDialog({ item, dentists, timeZone, slotMinutes, onClose }: {
  item: WaitItem; dentists: Dentist[]; timeZone: string; slotMinutes: number; onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const today = todayKey(timeZone)
  const [dentistId, setDentistId] = useState(item.dentistId ?? '')
  const [date, setDate] = useState(item.preferredFrom && item.preferredFrom > today ? item.preferredFrom : today)
  const [time, setTime] = useState('')
  const [duration, setDuration] = useState(slotMinutes)
  const ready = !!dentistId && !!date && !!time && duration >= 5 && duration <= 480
  const m = useMutation({
    mutationFn: () => post(`/api/waitlist/${item.id}/book`, { dentistId, startsAt: zonedToUtc(date, parseHHMM(time), timeZone), durationMinutes: duration }),
    onSuccess: () => { toast.success(t('schedule.created_ok')); invalidateSchedule(qc); onClose() },
    onError: (e) => { toast.error(e instanceof ApiError && e.status === 409 ? t('planner.conflict') : errorMessage(e, t)); invalidateSchedule(qc) },
  })
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('planner.findTime')} description={item.patientName}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (ready) m.mutate() }}>
        <Field label={t('schedule.dentist')}>{(a) => (
          <Select {...a} value={dentistId} onChange={(e) => setDentistId(e.target.value)}>
            <option value="">{t('waitlist.anyDentist')}</option>
            {dentists.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </Select>
        )}</Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('waitlist.date')}>{(a) => <Input {...a} type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label={t('waitlist.time')}>{(a) => <Input {...a} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
          <Field label={t('schedule.duration')}>{(a) => <Input {...a} type="number" min={5} max={480} step={5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />}</Field>
        </div>
        <SlotPicker from={date} duration={duration} dentistId={dentistId} timeZone={timeZone} onPick={(s) => {
          const p = zonedParts(s.startsAt, timeZone)
          setDentistId(s.dentistId); setDate(p.date); setTime(toHHMM(p.minutes))
        }} />
        {!ready && <p className="text-xs text-muted">{t('planner.pickTimeHint')}</p>}
        <Button type="submit" className="min-h-11" disabled={!ready} loading={m.isPending}>{t('waitlist.book')}</Button>
      </form>
    </Modal>
  )
}
