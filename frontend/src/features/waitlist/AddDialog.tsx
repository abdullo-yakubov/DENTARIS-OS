import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ui/dialog'
import { Button, Field, Input, Select } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { ApiError, post } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { Dentist, Patient } from '@/lib/types'
import { fullName } from '@/lib/utils'
import { PatientPicker } from '../schedule/PatientPicker'
import { invalidateSchedule } from '../schedule/queries'

/** Mount only while open. */
export function AddDialog({ dentists, onClose }: { dentists: Dentist[]; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [patient, setPatient] = useState<Patient | null>(null)
  const [dentistId, setDentistId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [note, setNote] = useState('')
  const m = useMutation({
    mutationFn: () => post('/api/waitlist', { patientId: patient?.id, dentistId: dentistId || null, preferredFrom: from || null, preferredTo: to || null, note: note.trim() || null }),
    onSuccess: () => { toast.success(t('common.saved')); invalidateSchedule(qc); onClose() },
    onError: (e) => toast.error(e instanceof ApiError && e.status === 409 ? t('waitlist.already') : errorMessage(e, t)),
  })
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('waitlist.add')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (patient) m.mutate() }}>
        <PatientPicker selectedId={patient?.id ?? ''} selectedName={patient ? fullName(patient) : ''} onPick={setPatient} />
        <Field label={t('schedule.dentist')}>{(a) => (
          <Select {...a} value={dentistId} onChange={(e) => setDentistId(e.target.value)}>
            <option value="">{t('waitlist.anyDentist')}</option>
            {dentists.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </Select>
        )}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('waitlist.from')}>{(a) => <Input {...a} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
          <Field label={t('waitlist.to')}>{(a) => <Input {...a} type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />}</Field>
        </div>
        <Field label={t('waitlist.note')}>{(a) => <Input {...a} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <Button type="submit" className="min-h-11" disabled={!patient} loading={m.isPending}>{t('common.save')}</Button>
      </form>
    </Modal>
  )
}
