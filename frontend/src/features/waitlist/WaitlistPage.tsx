import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, CalendarPlus, Phone, Plus, UserMinus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { ApiError, get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { Dentist, Paged, Patient } from '@/lib/types'
import { fullName } from '@/lib/utils'

interface WaitItem {
  id: string; patientId: string; patientName: string; phone: string | null; dentistId: string | null; dentistName: string | null
  preferredFrom: string | null; preferredTo: string | null; note: string | null; status: string; appointmentId: string | null; createdAt: string
}
interface Reminder { appointmentId: string; patientId: string; patientName: string; phone: string | null; dentistName: string; startsAt: string; status: string }

const KEY = ['waitlist']

export function WaitlistPage() {
  const { t } = useTranslation()
  const { can } = useAuth()
  const write = can(P.appointmentsWrite)
  const [adding, setAdding] = useState(false)
  const [booking, setBooking] = useState<WaitItem | null>(null)
  const [removing, setRemoving] = useState<WaitItem | null>(null)
  const [hours, setHours] = useState(48)
  const dentists = useQuery({ queryKey: ['dentists'], queryFn: () => get<Dentist[]>('/api/appointments/dentists') })
  const list = useQuery({ queryKey: KEY, queryFn: () => get<WaitItem[]>('/api/waitlist') })
  const reminders = useQuery({ queryKey: ['reminders', hours], queryFn: () => get<Reminder[]>(`/api/reminders?hours=${hours}`) })

  return (
    <div>
      <PageHeader title={t('waitlist.title')} subtitle={t('waitlist.subtitle')}
        actions={write ? <Button onClick={() => setAdding(true)}><Plus className="size-4" />{t('waitlist.add')}</Button> : undefined} />
      {list.isError ? <ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} /> : !list.data ? <Skeleton className="h-40" /> :
        list.data.length === 0 ? <EmptyState title={t('waitlist.empty')} /> : (
          <div className="grid gap-3 md:grid-cols-2">
            {list.data.map((w) => (
              <Card key={w.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">{w.patientName}</div>
                    {w.phone && <a className="flex items-center gap-1 text-sm text-brand-600" href={`tel:${w.phone}`}><Phone className="size-3.5" />{w.phone}</a>}
                  </div>
                  <Badge tone="warning">{t('waitlist.waiting')}</Badge>
                </div>
                <div className="mt-2 space-y-0.5 text-sm text-slate-500">
                  {w.dentistName && <div>{t('schedule.dentist')}: {w.dentistName}</div>}
                  {(w.preferredFrom || w.preferredTo) && <div>{t('waitlist.preferred')}: {w.preferredFrom ?? '…'} — {w.preferredTo ?? '…'}</div>}
                  {w.note && <div>{w.note}</div>}
                </div>
                {write && (
                  <div className="mt-3 flex gap-2">
                    <Button onClick={() => setBooking(w)}><CalendarPlus className="size-4" />{t('waitlist.book')}</Button>
                    <Button variant="ghost" onClick={() => setRemoving(w)}><UserMinus className="size-4" />{t('waitlist.remove')}</Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><BellRing className="size-5 text-brand-600" />{t('waitlist.reminders')}</h2>
          <Select aria-label={t('waitlist.window')} value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {[24, 48, 72, 168].map((h) => <option key={h} value={h}>{t('waitlist.nextHours', { count: h })}</option>)}
          </Select>
        </div>
        <p className="mb-3 text-sm text-slate-500">{t('waitlist.remindersHint')}</p>
        {reminders.isError ? <ErrorState message={errorMessage(reminders.error, t)} onRetry={() => void reminders.refetch()} /> : !reminders.data ? <Skeleton className="h-24" /> :
          reminders.data.length === 0 ? <EmptyState title={t('waitlist.noReminders')} /> : (
            <Card className="divide-y divide-slate-200/70 dark:divide-slate-700/60">
              {reminders.data.map((r) => (
                <div key={r.appointmentId} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <div>
                    <div className="font-medium">{r.patientName}</div>
                    <div className="text-slate-500">{new Date(r.startsAt).toLocaleString()} · {r.dentistName}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={r.status === 'Confirmed' ? 'success' : 'neutral'}>{t(`schedule.status.${r.status}`, r.status)}</Badge>
                    {r.phone && <a className="flex items-center gap-1 text-brand-600" href={`tel:${r.phone}`}><Phone className="size-3.5" />{r.phone}</a>}
                  </div>
                </div>
              ))}
            </Card>
          )}
      </section>

      <AddDialog open={adding} onOpenChange={setAdding} dentists={dentists.data ?? []} />
      <BookDialog item={booking} onClose={() => setBooking(null)} dentists={dentists.data ?? []} />
      <RemoveDialog item={removing} onClose={() => setRemoving(null)} />
    </div>
  )
}

function useRefresh() {
  const qc = useQueryClient()
  return () => { void qc.invalidateQueries({ queryKey: KEY }); void qc.invalidateQueries({ queryKey: ['reminders'] }); void qc.invalidateQueries({ queryKey: ['appointments'] }) }
}

function AddDialog({ open, onOpenChange, dentists }: { open: boolean; onOpenChange: (o: boolean) => void; dentists: Dentist[] }) {
  const { t } = useTranslation()
  const toast = useToast()
  const refresh = useRefresh()
  const [search, setSearch] = useState('')
  const [patient, setPatient] = useState<Patient | null>(null)
  const [dentistId, setDentistId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [note, setNote] = useState('')
  const found = useQuery({
    queryKey: ['patient-lookup', search], enabled: open && search.trim().length >= 2,
    queryFn: () => get<Paged<Patient>>(`/api/patients?pageSize=8&q=${encodeURIComponent(search.trim())}`),
  })
  const m = useMutation({
    mutationFn: () => post('/api/waitlist', { patientId: patient?.id, dentistId: dentistId || null, preferredFrom: from || null, preferredTo: to || null, note: note.trim() || null }),
    onSuccess: () => { toast.success(t('common.saved')); refresh(); setPatient(null); setSearch(''); setNote(''); setFrom(''); setTo(''); setDentistId(''); onOpenChange(false) },
    onError: (e) => toast.error(e instanceof ApiError && e.status === 409 ? t('waitlist.already') : errorMessage(e, t)),
  })
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('waitlist.add')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (patient) m.mutate() }}>
        <Field label={t('schedule.patient')} hint={patient ? fullName(patient) : undefined}>{(a) => <Input type="search" placeholder={t('schedule.pickPatient')} value={search} onChange={(e) => setSearch(e.target.value)} {...a} />}</Field>
        {found.data && search.trim().length >= 2 && (
          <ul className="max-h-40 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700" role="listbox" aria-label={t('schedule.patient')}>
            {found.data.items.map((p) => (
              <li key={p.id} role="option" aria-selected={p.id === patient?.id}>
                <button type="button" className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { setPatient(p); setSearch('') }}>
                  <span>{fullName(p)}</span><span className="text-slate-500">№ {p.number}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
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
        <Button type="submit" disabled={!patient || m.isPending}>{t('common.save')}</Button>
      </form>
    </Modal>
  )
}

function BookDialog({ item, onClose, dentists }: { item: WaitItem | null; onClose: () => void; dentists: Dentist[] }) {
  const { t } = useTranslation()
  const toast = useToast()
  const refresh = useRefresh()
  const [dentistId, setDentistId] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [time, setTime] = useState('09:00')
  const [duration, setDuration] = useState(30)
  const m = useMutation({
    mutationFn: () => post(`/api/waitlist/${item!.id}/book`, { dentistId: dentistId || item!.dentistId, startsAt: new Date(`${date}T${time}:00`).toISOString(), durationMinutes: duration }),
    onSuccess: () => { toast.success(t('schedule.created_ok')); refresh(); onClose() },
    onError: (e) => toast.error(e instanceof ApiError && e.status === 409 ? t('schedule.slotTaken') : errorMessage(e, t)),
  })
  const chosen = dentistId || item?.dentistId || ''
  return (
    <Modal open={!!item} onOpenChange={(o) => { if (!o) onClose() }} title={t('waitlist.book')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (chosen) m.mutate() }}>
        <div className="text-sm font-medium">{item?.patientName}</div>
        <Field label={t('schedule.dentist')}>{(a) => (
          <Select {...a} value={chosen} onChange={(e) => setDentistId(e.target.value)}>
            <option value="" disabled>—</option>
            {dentists.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </Select>
        )}</Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label={t('waitlist.date')}>{(a) => <Input {...a} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label={t('waitlist.time')}>{(a) => <Input {...a} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
          <Field label={t('schedule.duration')}>{(a) => <Input {...a} type="number" min={5} max={480} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />}</Field>
        </div>
        <Button type="submit" disabled={!chosen || m.isPending}>{t('waitlist.book')}</Button>
      </form>
    </Modal>
  )
}

function RemoveDialog({ item, onClose }: { item: WaitItem | null; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const refresh = useRefresh()
  const [reason, setReason] = useState('')
  const m = useMutation({
    mutationFn: () => post(`/api/waitlist/${item!.id}/remove`, { reason: reason.trim() }),
    onSuccess: () => { refresh(); setReason(''); onClose() },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  return (
    <Modal open={!!item} onOpenChange={(o) => { if (!o) onClose() }} title={t('waitlist.remove')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) m.mutate() }}>
        <div className="text-sm font-medium">{item?.patientName}</div>
        <Field label={t('waitlist.reason')}>{(a) => <Input {...a} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <Button type="submit" disabled={!reason.trim() || m.isPending}>{t('waitlist.remove')}</Button>
      </form>
    </Modal>
  )
}
