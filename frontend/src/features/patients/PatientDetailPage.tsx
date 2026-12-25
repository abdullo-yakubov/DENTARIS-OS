import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { SpecialtyCharts } from '@/features/specialty/SpecialtyCharts'
import { PatientTasksCard } from '@/features/tasks/PatientTasksCard'
import { MergedCardRedirect } from './MergedCardRedirect'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { longDate } from '@/components/clock/format'
import { dateKey } from '@/components/clock/zone'
import { ArrowLeft, Archive, ArchiveRestore, CalendarPlus, Pencil, Phone } from '@/components/icons'
import { Badge, Button, Card, ErrorState, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { HealthAlerts, HealthHistory } from '@/features/clinical/HealthHistory'
import { MedicalRecords } from '@/features/clinical/MedicalRecords'
import { PatientFiles } from '@/features/clinical/PatientFiles'
import { ToothChart } from '@/features/clinical/ToothChart'
import { TreatmentPlans } from '@/features/clinical/TreatmentPlans'
import { PatientDocuments } from '@/features/documents/PatientDocuments'
import { Invoices } from '@/features/finance/Invoices'
import { ApiError, get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { Patient } from '@/lib/types'
import { fullName } from '@/lib/utils'
import { ageOn } from './format'
import { PatientFormDialog } from './PatientForm'
import { PatientTabs } from './PatientTabs'
import { pickTab, visibleTabs, type PatientTab } from './tabs'

const Row = ({ k, v }: { k: string; v: string | null | undefined }) => (
  <div className="flex justify-between gap-4 py-2 text-sm"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words text-right font-medium">{v || '—'}</dd></div>
)

const ACTION = 'h-11 whitespace-nowrap'

export function PatientDetailPage() {
  const { id } = useParams()
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [params, setParams] = useSearchParams()
  const panelStart = useRef<HTMLDivElement>(null)
  const q = useQuery({ queryKey: ['patient', id], queryFn: () => get<Patient>(`/api/patients/${id}`), retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2 })
  const toggle = useMutation({
    mutationFn: () => post(`/api/patients/${id}/${q.data?.isArchived ? 'restore' : 'archive'}`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['patient', id] }); void qc.invalidateQueries({ queryKey: ['patients'] }) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const sexLabel = (s: string) => ({ Male: t('patients.male'), Female: t('patients.female'), Other: t('patients.other') }[s] ?? t('patients.unknown'))
  const date = (value: string) => {
    const [year = 0, month = 0, day = 0] = value.slice(0, 10).split('-').map(Number)
    return longDate({ year, month, day }, i18n.language)
  }

  if (q.isLoading) return <Skeleton className="h-72" />
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
  const p = q.data
  const clinical = can(P.clinicalRead)
  const tabs = visibleTabs(can)
  const tab = pickTab(params.get('tab'), tabs)
  const age = ageOn(p.birthDate, dateKey(Date.now()))
  const select = (next: PatientTab) => {
    setParams((prev) => {
      const out = new URLSearchParams(prev)
      if (next === 'overview') out.delete('tab')
      else out.set('tab', next)
      return out
    }, { replace: true })
    // Keep the start of the new section in view when the bar is already stuck.
    const start = panelStart.current
    if (start && start.getBoundingClientRect().top < 0) start.scrollIntoView()
  }

  return (
    <div>
      <Link to="/patients" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft size={14} /> {t('patients.title')}</Link>
      <header className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold tracking-tight">{fullName(p)}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span>{t('patients.card')} № {p.number}</span>
            {age !== null && p.birthDate && <span>{t('patientCard.age', { count: age })} · {date(p.birthDate)}</span>}
            {p.isArchived && <Badge tone="warning">{t('patients.archived')}</Badge>}
          </p>
          {p.phone && (
            <a href={`tel:${p.phone}`} className="mt-1 inline-flex min-h-11 items-center gap-2 font-medium text-brand hover:underline">
              <Phone size={16} /> {p.phone}
            </a>
          )}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {can(P.appointmentsWrite) && !p.isArchived && <Button asChild className={ACTION}><Link to={`/schedule?new=1&patient=${p.id}`}><CalendarPlus size={16} /> {t('dashboard.newAppointment')}</Link></Button>}
          {can(P.patientsWrite) && <Button variant="secondary" className={ACTION} onClick={() => setEditing(true)}><Pencil size={16} /> {t('patients.edit')}</Button>}
          {can(P.patientsWrite) && <Button variant="ghost" className={ACTION} loading={toggle.isPending} onClick={() => toggle.mutate()}>{p.isArchived ? <ArchiveRestore size={16} /> : <Archive size={16} />} {p.isArchived ? t('patients.restore') : t('patients.archive')}</Button>}
        </div>
      </header>

      <MergedCardRedirect patientId={p.id} />
      {clinical && <HealthAlerts patientId={p.id} />}
      <div ref={panelStart} />
      <PatientTabs tabs={tabs} active={tab} onSelect={select} />

      <div key={tab} role="tabpanel" id="patient-panel" aria-labelledby={`patient-tab-${tab}`} className="min-w-0 pt-4 animate-fade-in [&>*:first-child]:mt-0">
        {tab === 'overview' && (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card className="min-w-0 p-5"><h2 className="mb-1 font-semibold">{t('patients.details')}</h2>
                <dl className="divide-y divide-line">
                  <Row k={t('patients.birthDate')} v={p.birthDate ? date(p.birthDate) : null} />
                  <Row k={t('patients.sex')} v={sexLabel(p.sex)} />
                  <Row k={t('patients.created')} v={date(dateKey(p.createdAt))} />
                </dl></Card>
              <Card className="min-w-0 p-5"><h2 className="mb-1 font-semibold">{t('patients.contact')}</h2>
                <dl className="divide-y divide-line"><Row k={t('patients.phone')} v={p.phone} /><Row k={t('patients.email')} v={p.email} /><Row k={t('patients.address')} v={p.address} /></dl></Card>
              {p.note && <Card className="min-w-0 p-5 md:col-span-2"><h2 className="mb-2 font-semibold">{t('patients.note')}</h2><p className="whitespace-pre-wrap break-words text-sm">{p.note}</p></Card>}
            </div>
            <PatientTasksCard patientId={p.id} />
            {clinical && <HealthHistory patientId={p.id} />}
          </>
        )}
        {tab === 'teeth' && clinical && <><ToothChart patientId={p.id} /><TreatmentPlans patientId={p.id} /></>}
        {tab === 'records' && clinical && <><MedicalRecords patientId={p.id} /><PatientFiles patientId={p.id} /></>}
        {tab === 'specialty' && clinical && <SpecialtyCharts patientId={p.id} archived={p.isArchived} />}
        {tab === 'documents' && can(P.patientsRead) && <PatientDocuments patientId={p.id} archived={p.isArchived} />}
        {tab === 'finance' && can(P.financeRead) && <Invoices patientId={p.id} />}
      </div>
      {editing && <PatientFormDialog open onOpenChange={setEditing} patient={p} />}
    </div>
  )
}
