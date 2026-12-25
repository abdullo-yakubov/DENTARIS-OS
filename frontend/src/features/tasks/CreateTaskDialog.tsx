import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ui/dialog'
import { Button, Field, Input, Select, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { Patient } from '@/lib/types'
import { fullName } from '@/lib/utils'
import { PatientPicker } from '../schedule/PatientPicker'
import { useClinic } from '../schedule/queries'
import { todayKey } from '../schedule/time'
import { PRIORITIES, type Assignee, type TaskPriority } from './api'

export function CreateTaskDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation()
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('tasks.create')}>
      <CreateForm onDone={() => onOpenChange(false)} />
    </Modal>
  )
}

/** Mounted only while the dialog is open, so every new task starts blank. */
function CreateForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const { can } = useAuth()
  const { timeZone } = useClinic()
  const toast = useToast()
  const qc = useQueryClient()
  const today = todayKey(timeZone)
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [patient, setPatient] = useState<Patient | null>(null)
  const [assigneeId, setAssigneeId] = useState('')
  const [due, setDue] = useState<string | null>(null)
  const [priority, setPriority] = useState<TaskPriority>('Normal')
  const [clinical, setClinical] = useState(false)
  const people = useQuery({ queryKey: ['tasks', 'assignees'], queryFn: () => get<Assignee[]>('/api/tasks/assignees') })
  const m = useMutation({
    mutationFn: () => post('/api/tasks', {
      title: title.trim(), note: note.trim() || null, patientId: patient?.id ?? null,
      assigneeId: assigneeId || null, dueOn: due || today, priority, clinical,
    }),
    onSuccess: () => { toast.success(t('common.saved')); onDone(); return qc.invalidateQueries({ queryKey: ['tasks'] }) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
      <Field label={t('tasks.titleField')}>{(a) => <Input {...a} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field label={t('tasks.note')}>{(a) => <Textarea {...a} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      {can(P.patientsRead) && <PatientPicker label={t('tasks.searchPatient')} selectedId={patient?.id ?? ''} selectedName={patient ? fullName(patient) : ''} onPick={setPatient} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('tasks.due')}>{(a) => <Input {...a} type="date" min={today} value={due ?? today} onChange={(e) => setDue(e.target.value)} />}</Field>
        <Field label={t('tasks.priority.label')}>{(a) => (
          <Select {...a} value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{t(`tasks.priority.${p}`)}</option>)}
          </Select>
        )}</Field>
      </div>
      <Field label={t('tasks.assignee')}>{(a) => (
        <Select {...a} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
          <option value="">{t('tasks.unassigned')}</option>
          {people.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      )}</Field>
      {can(P.clinicalRead) && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={clinical} onChange={(e) => setClinical(e.target.checked)} />{t('tasks.clinical')}</label>}
      <Button type="submit" disabled={!title.trim() || m.isPending}>{t('common.save')}</Button>
    </form>
  )
}
