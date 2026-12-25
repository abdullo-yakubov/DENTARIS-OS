import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, CheckCircle2, FlaskConical, Plus, ShieldCheck, Stethoscope, Wrench } from '@/components/icons'
import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { ApiError, get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { Paged, Patient } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useClinic } from '../schedule/queries'
import { todayKey } from '../schedule/time'
import { formatDate, formatNumber } from './forecast'
import { CycleJournal, SterilizationAlerts } from './SterilizationJournal'
const fullName = (p: Patient) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(' ')

interface Equip { id: string; name: string; kind: string; serialNumber: string | null; lastServiceOn: string | null; nextServiceOn: string | null; serviceDue: boolean }
interface Lab { id: string; patientName: string; labName: string; workType: string; tooth: number | null; sentOn: string; dueOn: string; cost: number | null; status: string; overdue: boolean; cancelReason: string | null }

const KINDS = ['Autoclave', 'DentalUnit', 'XRay', 'Compressor', 'Other']
type Tab = 'equipment' | 'sterilization' | 'lab'

export function OperationsPage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('equipment')
  // Arrow keys move between tabs, as the tablist role promises.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = tabs[(tabs.findIndex((x) => x.id === tab) + step + tabs.length) % tabs.length]
    if (!next) return
    setTab(next.id)
    document.getElementById(`ops-tab-${next.id}`)?.focus()
  }
  const tabs: { id: Tab; icon: typeof Wrench }[] = [{ id: 'equipment', icon: Wrench }, { id: 'sterilization', icon: ShieldCheck }, { id: 'lab', icon: FlaskConical }]
  return (
    <div>
      <PageHeader title={t('ops.title')} subtitle={t('ops.subtitle')} />
      <SterilizationAlerts />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label={t('stock.ops.sections')} onKeyDown={onKey}>
        {tabs.map(({ id, icon: Icon }) => (
          <Button key={id} id={`ops-tab-${id}`} role="tab" aria-selected={tab === id} aria-controls="ops-panel" tabIndex={tab === id ? 0 : -1} className="h-auto min-h-11" variant={tab === id ? 'primary' : 'secondary'} onClick={() => setTab(id)}><Icon className="size-4 shrink-0" />{t(`ops.tabs.${id}`)}</Button>
        ))}
      </div>
      <div id="ops-panel" role="tabpanel" aria-labelledby={`ops-tab-${tab}`}>
        {tab === 'equipment' && <EquipmentTab />}
        {tab === 'sterilization' && <SterilizationTab />}
        {tab === 'lab' && <LabTab />}
      </div>
    </div>
  )
}

function useSave<T>(path: string, body: () => unknown, key: string, done: (r: T) => void) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => post<T>(path, body()),
    onSuccess: (r) => { toast.success(t('common.saved')); void qc.invalidateQueries({ queryKey: ['ops', key] }); done(r) },
    onError: (e) => toast.error(e instanceof ApiError && e.status === 409 ? t('ops.conflict') : errorMessage(e, t)),
  })
}

function EquipmentTab() {
  const { t, i18n } = useTranslation()
  const write = useAuth().can(P.inventoryWrite)
  const [adding, setAdding] = useState(false)
  const [servicing, setServicing] = useState<Equip | null>(null)
  const q = useQuery({ queryKey: ['ops', 'equipment'], queryFn: () => get<Equip[]>('/api/operations/equipment') })
  return (
    <>
      {write && <div className="mb-3"><Button className="min-h-11" onClick={() => setAdding(true)}><Plus className="size-4" />{t('ops.addEquipment')}</Button></div>}
      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : !q.data ? <Skeleton className="h-40" /> :
        q.data.length === 0 ? <EmptyState title={t('ops.noEquipment')} action={write ? <Button variant="secondary" className="min-h-11" onClick={() => setAdding(true)}>{t('ops.addEquipment')}</Button> : undefined} /> : (
          <div className="grid gap-3 md:grid-cols-2">
            {q.data.map((e) => (
              <Card key={e.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 break-words"><div className="font-semibold">{e.name}</div><div className="text-sm text-muted">{t(`ops.kinds.${e.kind}`)}{e.serialNumber ? ` · ${e.serialNumber}` : ''}</div></div>
                  {e.serviceDue ? <Badge tone="danger">{t('ops.serviceDue')}</Badge> : <Badge tone="success">{t('ops.ok')}</Badge>}
                </div>
                <div className="mt-2 text-sm text-muted">
                  <div>{t('ops.lastService')}: {formatDate(e.lastServiceOn, i18n.language)}</div><div>{t('ops.nextService')}: {formatDate(e.nextServiceOn, i18n.language)}</div>
                </div>
                {write && <div className="mt-3"><Button size="sm" variant="secondary" className="min-h-11" onClick={() => setServicing(e)}><Stethoscope className="size-4" />{t('ops.recordService')}</Button></div>}
              </Card>
            ))}
          </div>
        )}
      <AddEquipment open={adding} onOpenChange={setAdding} />
      <ServiceDialog item={servicing} onClose={() => setServicing(null)} />
    </>
  )
}

function AddEquipment({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(''); const [kind, setKind] = useState('Autoclave'); const [serial, setSerial] = useState(''); const [next, setNext] = useState('')
  const m = useSave('/api/operations/equipment', () => ({ name: name.trim(), kind, serialNumber: serial.trim() || null, nextServiceOn: next || null }), 'equipment', () => { setName(''); setSerial(''); setNext(''); onOpenChange(false) })
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('ops.addEquipment')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <Field label={t('ops.name')}>{(a) => <Input {...a} maxLength={150} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label={t('ops.kind')}>{(a) => <Select {...a} value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k} value={k}>{t(`ops.kinds.${k}`)}</option>)}</Select>}</Field>
        <Field label={t('ops.serial')}>{(a) => <Input {...a} maxLength={80} value={serial} onChange={(e) => setSerial(e.target.value)} />}</Field>
        <Field label={t('ops.nextService')}>{(a) => <Input {...a} type="date" value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
        <Button type="submit" disabled={m.isPending || !name.trim()}>{t('common.save')}</Button>
      </form>
    </Modal>
  )
}

function ServiceDialog({ item, onClose }: { item: Equip | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { timeZone } = useClinic()
  const today = todayKey(timeZone)
  const [picked, setDone] = useState<string | null>(null); const done = picked ?? today; const [next, setNext] = useState('')
  const close = () => { setDone(null); setNext(''); onClose() }
  const m = useSave(`/api/operations/equipment/${item?.id}/service`, () => ({ doneOn: done, nextServiceOn: next || null }), 'equipment', close)
  return (
    <Modal open={!!item} onOpenChange={(o) => { if (!o) close() }} title={t('ops.recordService')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <div className="text-sm font-medium">{item?.name}</div>
        <Field label={t('ops.serviceDate')}>{(a) => <Input {...a} type="date" max={today} value={done} onChange={(e) => setDone(e.target.value)} />}</Field>
        <Field label={t('ops.nextService')}>{(a) => <Input {...a} type="date" min={done} value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
        <Button type="submit" disabled={m.isPending || !done}>{t('common.save')}</Button>
      </form>
    </Modal>
  )
}

function SterilizationTab() {
  const { t } = useTranslation()
  const write = useAuth().can(P.inventoryWrite)
  const [adding, setAdding] = useState(false)
  return (
    <>
      <p className="mb-3 text-sm text-muted">{t('ops.sterilizationHint')}</p>
      {write && <div className="mb-3"><Button className="min-h-11" onClick={() => setAdding(true)}><Plus className="size-4" />{t('ops.addCycle')}</Button></div>}
      <CycleJournal onAdd={write ? () => setAdding(true) : null} />
      <CycleDialog open={adding} onOpenChange={setAdding} />
    </>
  )
}

function CycleDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const eq = useQuery({ queryKey: ['ops', 'equipment'], enabled: open, queryFn: () => get<Equip[]>('/api/operations/equipment') })
  const autoclaves = (eq.data ?? []).filter((e) => e.kind === 'Autoclave')
  const [equipmentId, setEquipmentId] = useState(''); const [batch, setBatch] = useState(''); const [program, setProgram] = useState('134°C / 18 min'); const [passed, setPassed] = useState(true); const [note, setNote] = useState('')
  const chosen = equipmentId || autoclaves[0]?.id || ''
  const m = useSave('/api/operations/sterilization', () => ({ equipmentId: chosen, batchCode: batch.trim(), program: program.trim(), passed, note: note.trim() || null }), 'sterilization', () => { setBatch(''); setNote(''); setPassed(true); onOpenChange(false); void qc.invalidateQueries({ queryKey: ['sterilization'] }) })
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('ops.addCycle')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <Field label={t('ops.autoclave')}>{(a) => <Select {...a} value={chosen} onChange={(e) => setEquipmentId(e.target.value)}>{autoclaves.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
        {open && eq.data && autoclaves.length === 0 && <p className="text-sm text-warning">{t('ops.noAutoclave')}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('ops.batch')}>{(a) => <Input {...a} maxLength={60} value={batch} onChange={(e) => setBatch(e.target.value)} />}</Field>
          <Field label={t('ops.program')}>{(a) => <Input {...a} maxLength={60} value={program} onChange={(e) => setProgram(e.target.value)} />}</Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={passed} onChange={(e) => setPassed(e.target.checked)} />{t('ops.indicatorPassed')}</label>
        <Field label={t('ops.note')} hint={!passed ? t('ops.failNote') : undefined}>{(a) => <Input {...a} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <Button type="submit" disabled={m.isPending || !chosen || !batch.trim() || !program.trim() || (!passed && !note.trim())}>{t('common.save')}</Button>
      </form>
    </Modal>
  )
}

function LabTab() {
  const { t, i18n } = useTranslation()
  const write = useAuth().can(P.inventoryWrite)
  const [adding, setAdding] = useState(false)
  const [cancelling, setCancelling] = useState<Lab | null>(null)
  const q = useQuery({ queryKey: ['ops', 'lab'], queryFn: () => get<Lab[]>('/api/operations/lab-orders') })
  const qc = useQueryClient(); const toast = useToast()
  const recv = useMutation({
    mutationFn: (id: string) => post(`/api/operations/lab-orders/${id}/receive`, {}),
    // Returned so the button stays disabled until the list is fresh.
    onSuccess: () => { toast.success(t('common.saved')); return qc.invalidateQueries({ queryKey: ['ops', 'lab'] }) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  return (
    <>
      {write && <div className="mb-3"><Button className="min-h-11" onClick={() => setAdding(true)}><Plus className="size-4" />{t('ops.addLab')}</Button></div>}
      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : !q.data ? <Skeleton className="h-40" /> :
        q.data.length === 0 ? <EmptyState title={t('ops.noLab')} action={write ? <Button variant="secondary" className="min-h-11" onClick={() => setAdding(true)}>{t('ops.addLab')}</Button> : undefined} /> : (
          <div className="grid gap-3 md:grid-cols-2">
            {q.data.map((o) => (
              <Card key={o.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 break-words"><div className="font-semibold">{o.workType}{o.tooth ? ` · ${o.tooth}` : ''}</div><div className="text-sm text-muted">{o.patientName} · {o.labName}</div></div>
                  <Badge tone={o.status === 'Received' ? 'success' : o.status === 'Cancelled' ? 'neutral' : o.overdue ? 'danger' : 'warning'}>{o.overdue ? t('ops.overdue') : t(`ops.labStatus.${o.status}`)}</Badge>
                </div>
                <div className="mt-2 text-sm text-muted">{t('ops.sent')}: {formatDate(o.sentOn, i18n.language)} · {t('ops.due')}: {formatDate(o.dueOn, i18n.language)}{o.cost != null ? ` · ${formatNumber(o.cost, i18n.language)}` : ''}{o.cancelReason ? ` · ${o.cancelReason}` : ''}</div>
                {write && o.status === 'Sent' && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" className="min-h-11" onClick={() => recv.mutate(o.id)} disabled={recv.isPending}><CheckCircle2 className="size-4" />{t('ops.receive')}</Button>
                    <Button size="sm" variant="ghost" className="min-h-11" onClick={() => setCancelling(o)}><Ban className="size-4" />{t('ops.cancel')}</Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      <LabDialog open={adding} onOpenChange={setAdding} />
      <CancelDialog item={cancelling} onClose={() => setCancelling(null)} />
    </>
  )
}

function LabDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState(''); const [patient, setPatient] = useState<Patient | null>(null)
  const [lab, setLab] = useState(''); const [work, setWork] = useState(''); const [tooth, setTooth] = useState(''); const [due, setDue] = useState(''); const [cost, setCost] = useState('')
  const found = useQuery({ queryKey: ['patient-lookup', search], enabled: open && search.trim().length >= 2, queryFn: () => get<Paged<Patient>>(`/api/patients?pageSize=8&q=${encodeURIComponent(search.trim())}`) })
  const m = useSave('/api/operations/lab-orders', () => ({ patientId: patient?.id, labName: lab.trim(), workType: work.trim(), tooth: tooth ? Number(tooth) : null, dueOn: due, cost: cost ? Number(cost) : null }), 'lab',
    () => { setPatient(null); setSearch(''); setLab(''); setWork(''); setTooth(''); setDue(''); setCost(''); onOpenChange(false) })
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('ops.addLab')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (patient) m.mutate() }}>
        <Field label={t('schedule.patient')} hint={patient ? fullName(patient) : undefined}>{(a) => <Input {...a} type="search" placeholder={t('schedule.pickPatient')} value={search} onChange={(e) => setSearch(e.target.value)} />}</Field>
        {found.data && search.trim().length >= 2 && (
          <ul className="max-h-40 overflow-auto rounded-lg border border-line" aria-label={t('schedule.patient')}>
            {found.data.items.map((p) => (
              <li key={p.id}>
                <button type="button" aria-pressed={p.id === patient?.id} className={cn('flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2', p.id === patient?.id && 'bg-surface-2')} onClick={() => { setPatient(p); setSearch('') }}><span>{fullName(p)}</span><span className="text-muted">№ {p.number}</span></button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('ops.lab')}>{(a) => <Input {...a} maxLength={150} value={lab} onChange={(e) => setLab(e.target.value)} />}</Field>
          <Field label={t('ops.work')}>{(a) => <Input {...a} maxLength={150} value={work} onChange={(e) => setWork(e.target.value)} />}</Field>
          <Field label={t('ops.tooth')}>{(a) => <Input {...a} type="number" min="11" max="85" value={tooth} onChange={(e) => setTooth(e.target.value)} />}</Field>
          <Field label={t('ops.due')}>{(a) => <Input {...a} type="date" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
        </div>
        <Field label={t('ops.cost')}>{(a) => <Input {...a} type="number" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} />}</Field>
        <Button type="submit" disabled={m.isPending || !patient || !lab.trim() || !work.trim() || !due}>{t('common.save')}</Button>
      </form>
    </Modal>
  )
}

function CancelDialog({ item, onClose }: { item: Lab | null; onClose: () => void }) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')
  const close = () => { setReason(''); onClose() }
  const m = useSave(`/api/operations/lab-orders/${item?.id}/cancel`, () => ({ reason: reason.trim() }), 'lab', close)
  return (
    <Modal open={!!item} onOpenChange={(o) => { if (!o) close() }} title={t('ops.cancel')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <div className="text-sm">{item?.workType} — {item?.patientName}</div>
        <Field label={t('ops.reason')}>{(a) => <Input {...a} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <Button type="submit" variant="danger" disabled={m.isPending || !reason.trim()}>{t('ops.cancel')}</Button>
      </form>
    </Modal>
  )
}
