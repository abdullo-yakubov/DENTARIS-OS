import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ui/dialog'
import { Button, Field, Input, Select, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { ApiError, post } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { fullName } from '@/lib/utils'
import { PatientPicker } from '../schedule/PatientPicker'
import { invalidateSchedule, useDentists } from '../schedule/queries'
import { formatDateTime, parseHHMM, toHHMM, todayKey, zonedParts, zonedToUtc } from '../schedule/time'
import { HoldNotice } from './HoldNotice'
import type { BookingRequest } from './types'

const refresh = (qc: QueryClient) => Promise.all([qc.invalidateQueries({ queryKey: ['booking'] }), invalidateSchedule(qc)])
const NEW = 'new'

/** A match is preselected only when the name agrees too: relatives often share one phone. */
function initialPatient(r: BookingRequest) {
  if (r.matches.length === 0) return NEW
  const name = `${r.lastName} ${r.firstName}`.toLowerCase()
  const same = r.matches.filter((m) => `${m.fullName} `.toLowerCase().startsWith(`${name} `))
  return same.length === 1 ? same[0]!.patientId : ''
}

/** Turns a request into an appointment. Mount only while open. */
export function ConfirmDialog({ request, timeZone, onClose }: { request: BookingRequest; timeZone: string; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const dentists = useDentists()
  const start = zonedParts(request.startsAt, timeZone)
  const [patient, setPatient] = useState(() => initialPatient(request))
  const [found, setFound] = useState<{ id: string; name: string } | null>(null)
  const [change, setChange] = useState(request.slotFree === false)
  const [dentistId, setDentistId] = useState(request.dentistId)
  const [date, setDate] = useState(start.date)
  const [time, setTime] = useState(toHHMM(start.minutes))
  const ready = !!patient && (!change || (!!dentistId && !!date && !!time))

  const m = useMutation({
    mutationFn: () => post(`/api/booking/requests/${request.id}/confirm`, {
      patientId: patient === NEW ? null : patient,
      startsAt: change ? zonedToUtc(date, parseHHMM(time), timeZone) : null,
      dentistId: change ? dentistId : null,
    }),
    onSuccess: () => { toast.success(t('booking.confirm.done')); void refresh(qc); onClose() },
    onError: (e) => {
      // Booking conflicts carry their own code; any other 409 here means the appointment does not fit.
      const other = e instanceof ApiError && e.status === 409 && !e.code?.startsWith('booking.')
      toast.error(other ? t('booking.confirm.conflict') : errorMessage(e, t))
      void refresh(qc)
    },
  })

  const option = (value: string, label: string) => (
    <label key={value} className="flex min-h-11 items-center gap-3 rounded-lg border border-line px-3 text-sm">
      <input type="radio" name="patient" className="h-4 w-4 shrink-0" checked={patient === value} onChange={() => setPatient(value)} />
      <span className="min-w-0 break-words">{label}</span>
    </label>
  )

  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('booking.confirm.title')}
      description={`${request.lastName} ${request.firstName} · ${formatDateTime(request.startsAt, timeZone, i18n.language)} · ${request.dentistName}`}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (ready) m.mutate() }}>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">{t('booking.confirm.patient')}</legend>
          {request.matches.map((x) => option(x.patientId, `${x.fullName} · № ${x.number}`))}
          {found && !request.matches.some((x) => x.patientId === found.id) && option(found.id, found.name)}
          {option(NEW, t('booking.confirm.newPatient'))}
        </fieldset>
        <PatientPicker label={t('booking.confirm.findPatient')} selectedId={patient === NEW ? '' : patient} selectedName={found?.id === patient ? found.name : ''}
          onPick={(p) => { setFound({ id: p.id, name: `${fullName(p)} · № ${p.number}` }); setPatient(p.id) }} />
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={change} onChange={(e) => setChange(e.target.checked)} />
          {t('booking.confirm.otherTime')}
        </label>
        {change && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label={t('schedule.dentist')}>{(a) => (
                <Select {...a} className="h-11" value={dentistId} onChange={(e) => setDentistId(e.target.value)}>
                  {!dentists.data?.some((d) => d.id === request.dentistId) && <option value={request.dentistId}>{request.dentistName}</option>}
                  {dentists.data?.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
                </Select>
              )}</Field>
            </div>
            <Field label={t('booking.confirm.date')}>{(a) => <Input {...a} className="h-11" type="date" min={todayKey(timeZone)} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
            <Field label={t('booking.confirm.time')} hint={timeZone}>{(a) => <Input {...a} className="h-11" type="time" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
          </div>
        )}
        {!change && request.heldByOther && <p role="status" className="text-sm text-warning">{t('booking.heldByOther')}</p>}
        {change && date && time && <HoldNotice dentistId={dentistId} startsAt={zonedToUtc(date, parseHHMM(time), timeZone)} durationMinutes={request.durationMinutes} timeZone={timeZone} />}
        <p className="text-xs text-muted">{t('booking.callReminder')}</p>
        <Button type="submit" className="min-h-11" disabled={!ready} loading={m.isPending}>{t('booking.confirm.action')}</Button>
      </form>
    </Modal>
  )
}

export function DeclineDialog({ request, onClose }: { request: BookingRequest; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [reason, setReason] = useState('')
  const m = useMutation({
    mutationFn: () => post(`/api/booking/requests/${request.id}/decline`, { reason: reason.trim() }),
    onSuccess: () => { toast.success(t('booking.decline.done')); void refresh(qc); onClose() },
    onError: (e) => {
      toast.error(errorMessage(e, t))
      void refresh(qc)
    },
  })
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('booking.decline.title')} description={`${request.lastName} ${request.firstName}`}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) m.mutate() }}>
        <Field label={t('booking.reason')} hint={t('booking.callReminder')}>
          {(a) => <Textarea {...a} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <Button type="submit" variant="danger" className="min-h-11" disabled={!reason.trim()} loading={m.isPending}>{t('booking.decline.action')}</Button>
      </form>
    </Modal>
  )
}
