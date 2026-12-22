import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { ApiError, get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { Appointment, AppointmentStatus, ClinicSettings, Dentist, Paged, Patient } from '@/lib/types'
import { emptyToNull, fullName } from '@/lib/utils'
import { statusTone } from './status'

const pad = (n: number) => String(n).padStart(2, '0')
const toDateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const NEXT: Partial<Record<AppointmentStatus, AppointmentStatus>> = { Scheduled: 'Confirmed', Confirmed: 'Arrived', Arrived: 'InProgress', InProgress: 'Completed' }

export function SchedulePage() {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [day, setDay] = useState(() => toDateKey(new Date()))
  const [dentistId, setDentistId] = useState('')
  const [cancelId, setCancelId] = useState<string | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const creating = params.get('new') === '1' && can(P.appointmentsWrite)

  const from = useMemo(() => new Date(`${day}T00:00:00`), [day])
  const to = useMemo(() => new Date(from.getTime() + 24 * 3600 * 1000), [from])
  const dentists = useQuery({ queryKey: ['dentists'], queryFn: () => get<Dentist[]>('/api/appointments/dentists') })
  const list = useQuery({
    queryKey: ['appointments', day, dentistId],
    queryFn: () => get<Appointment[]>(`/api/appointments?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}${dentistId ? `&dentistId=${dentistId}` : ''}`),
  })
  const shift = (n: number) => setDay(toDateKey(new Date(from.getFullYear(), from.getMonth(), from.getDate() + n)))
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['appointments'] }); void qc.invalidateQueries({ queryKey: ['dashboard'] }) }

  const advance = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AppointmentStatus }) => post(`/api/appointments/${id}/status`, { status }),
    onSuccess: refresh, onError: (e) => toast.error(errorMessage(e, t)),
  })
  const cancel = useMutation({
    mutationFn: () => post(`/api/appointments/${cancelId}/cancel`, { reason: cancelReason.trim() || '—' }),
    onSuccess: () => { toast.success(t('schedule.cancelled_ok')); setCancelId(null); setCancelReason(''); refresh() },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const time = (iso: string) => new Date(iso).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })

  return (
    <div>
      <PageHeader title={t('schedule.title')} actions={can(P.appointmentsWrite) && <Button onClick={() => setParams({ new: '1' })}><Plus size={16} /> {t('schedule.add')}</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" aria-label={t('common.prev')} onClick={() => shift(-1)}><ChevronLeft size={16} /></Button>
            <Input type="date" aria-label={t('schedule.day')} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="w-44" />
            <Button variant="ghost" size="sm" aria-label={t('common.next')} onClick={() => shift(1)}><ChevronRight size={16} /></Button>
            <Button variant="secondary" size="sm" onClick={() => setDay(toDateKey(new Date()))}>{t('schedule.today')}</Button>
          </div>
          <Select aria-label={t('schedule.dentist')} value={dentistId} onChange={(e) => setDentistId(e.target.value)} className="w-56">
            <option value="">{t('schedule.allDentists')}</option>
            {dentists.data?.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </Select>
        </div>
        {list.isError ? <ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} /> : list.isLoading ? (
          <div className="space-y-3 p-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : !list.data?.length ? <EmptyState title={t('schedule.empty')} /> : (
          <ul className="divide-y divide-line">
            {list.data.map((a) => {
              const next = NEXT[a.status]
              const active = a.status !== 'Cancelled' && a.status !== 'Completed' && a.status !== 'NoShow'
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-4 p-4">
                  <div className="w-28 shrink-0 text-sm tabular-nums"><span className="font-semibold">{time(a.startsAt)}</span> – {time(a.endsAt)}</div>
                  <div className="min-w-48 flex-1">
                    <div className="font-medium">{a.patientName}</div>
                    <div className="text-xs text-muted">{a.dentistName}{a.reason ? ` · ${a.reason}` : ''}</div>
                  </div>
                  <Badge tone={statusTone(a.status)}>{t(`schedule.status.${a.status}`)}</Badge>
                  {can(P.appointmentsWrite) && active && (
                    <div className="flex gap-1">
                      {next && <Button size="sm" variant="secondary" loading={advance.isPending && advance.variables?.id === a.id} onClick={() => advance.mutate({ id: a.id, status: next })}>{t(`schedule.status.${next}`)}</Button>}
                      <Button size="sm" variant="ghost" aria-label={t('schedule.cancelAppt')} onClick={() => setCancelId(a.id)}><X size={16} /></Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <AppointmentDialog open={creating} onOpenChange={(o) => { if (!o) setParams({}) }} dentists={dentists.data ?? []} initialPatientId={params.get('patient') ?? ''} defaultDay={day} onDone={refresh} />

      <Modal open={cancelId !== null} onOpenChange={(o) => { if (!o) setCancelId(null) }} title={t('schedule.cancelAppt')}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); cancel.mutate() }}>
          <Field label={t('schedule.cancelReason')}>{(a) => <Input autoFocus value={cancelReason} maxLength={500} onChange={(e) => setCancelReason(e.target.value)} {...a} />}</Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCancelId(null)}>{t('common.cancel')}</Button>
            <Button type="submit" variant="danger" loading={cancel.isPending}>{t('schedule.cancelAppt')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

function AppointmentDialog({ open, onOpenChange, dentists, initialPatientId, defaultDay, onDone }: {
  open: boolean; onOpenChange: (o: boolean) => void; dentists: Dentist[]; initialPatientId: string; defaultDay: string; onDone: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const req = t('common.required')
  const [search, setSearch] = useState('')
  const [slotError, setSlotError] = useState<string | null>(null)
  const settings = useQuery({ queryKey: ['clinic-settings'], queryFn: () => get<ClinicSettings>('/api/clinic'), enabled: open })
  const found = useQuery({
    queryKey: ['patient-lookup', search], enabled: open && search.trim().length >= 2,
    queryFn: () => get<Paged<Patient>>(`/api/patients?pageSize=8&q=${encodeURIComponent(search.trim())}`),
  })
  const preset = useQuery({ queryKey: ['patient', initialPatientId], enabled: open && !!initialPatientId, queryFn: () => get<Patient>(`/api/patients/${initialPatientId}`) })
  const schema = z.object({
    patientId: z.string().min(1, req), dentistId: z.string().min(1, req), date: z.string().min(1, req), time: z.string().min(1, req),
    duration: z.coerce.number().int().min(5).max(480), reason: z.string().max(500).optional(),
  })
  type In = z.input<typeof schema>
  const { register, handleSubmit, setValue, watch, reset, formState: { errors } } = useForm<In, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    values: { patientId: initialPatientId, dentistId: dentists.length === 1 ? dentists[0]!.id : '', date: defaultDay, time: settings.data?.workdayStart.slice(0, 5) ?? '09:00', duration: settings.data?.slotMinutes ?? 30, reason: '' },
  })
  const pid = watch('patientId')
  const [pickedName, setPickedName] = useState('')
  const shownName = pickedName || (preset.data?.id === pid ? fullName(preset.data) : '')

  const m = useMutation({
    mutationFn: (v: z.output<typeof schema>) => post('/api/appointments', {
      patientId: v.patientId, dentistId: v.dentistId, startsAt: new Date(`${v.date}T${v.time}:00`).toISOString(),
      durationMinutes: v.duration, reason: emptyToNull(v.reason),
    }),
    onSuccess: () => { toast.success(t('schedule.created_ok')); onDone(); reset(); setSearch(''); setPickedName(''); onOpenChange(false) },
    onError: (e) => { if (e instanceof ApiError && e.status === 409) setSlotError(t('schedule.slotTaken')); else toast.error(errorMessage(e, t)) },
  })

  return (
    <Modal open={open} onOpenChange={(o) => { if (!o) { setSlotError(null); setSearch('') } onOpenChange(o) }} title={t('schedule.add')}>
      {dentists.length === 0 && <p className="mb-3 rounded-lg bg-warning/10 p-3 text-sm text-warning">{t('schedule.noDentists')}</p>}
      <form className="grid gap-4 sm:grid-cols-2" noValidate onSubmit={(e) => { setSlotError(null); void handleSubmit((v) => m.mutate(v))(e) }}>
        <div className="sm:col-span-2">
          <Field label={t('schedule.patient')} error={errors.patientId?.message} hint={shownName || undefined}>
            {(a) => <>
              <Input type="search" placeholder={t('schedule.pickPatient')} value={search} onChange={(e) => setSearch(e.target.value)} {...a} />
              <input type="hidden" {...register('patientId')} />
            </>}
          </Field>
          {found.data && search.trim().length >= 2 && (
            <ul className="mt-2 max-h-40 overflow-auto rounded-lg border border-line" role="listbox" aria-label={t('schedule.patient')}>
              {found.data.items.length === 0 && <li className="p-3 text-sm text-muted">{t('patients.empty')}</li>}
              {found.data.items.map((p) => (
                <li key={p.id} role="option" aria-selected={p.id === pid}>
                  <button type="button" className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => { setValue('patientId', p.id, { shouldValidate: true }); setPickedName(fullName(p)); setSearch('') }}>
                    <span>{fullName(p)}</span><span className="text-muted">№ {p.number}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Field label={t('schedule.dentist')} error={errors.dentistId?.message}>{(a) => (
          <Select {...a} {...register('dentistId')}><option value="" />{dentists.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}</Select>
        )}</Field>
        <Field label={t('schedule.day')} error={errors.date?.message}>{(a) => <Input type="date" {...a} {...register('date')} />}</Field>
        <Field label={t('schedule.start')} error={errors.time?.message}>{(a) => <Input type="time" {...a} {...register('time')} />}</Field>
        <Field label={t('schedule.duration')} error={errors.duration?.message}>{(a) => <Input type="number" min={5} max={480} step={5} {...a} {...register('duration')} />}</Field>
        <div className="sm:col-span-2"><Field label={t('schedule.reason')} error={errors.reason?.message}>{(a) => <Input {...a} {...register('reason')} />}</Field></div>
        {slotError && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger sm:col-span-2">{slotError}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button type="submit" loading={m.isPending}>{t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  )
}
