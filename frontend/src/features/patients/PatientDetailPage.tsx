import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Archive, ArchiveRestore, CalendarPlus, Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { ApiError } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { Patient } from '@/lib/types'
import { fullName } from '@/lib/utils'
import { MedicalRecords } from '@/features/clinical/MedicalRecords'
import { HealthHistory } from '@/features/clinical/HealthHistory'
import { PatientFiles } from '@/features/clinical/PatientFiles'
import { Invoices } from '@/features/finance/Invoices'
import { TreatmentPlans } from '@/features/clinical/TreatmentPlans'
import { ToothChart } from '@/features/clinical/ToothChart'
import { PatientFormDialog } from './PatientForm'

const Row = ({ k, v }: { k: string; v: string | null | undefined }) => (
  <div className="flex justify-between gap-4 py-2.5 text-sm"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v || '—'}</dd></div>
)

export function PatientDetailPage() {
  const { id } = useParams()
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const q = useQuery({ queryKey: ['patient', id], queryFn: () => get<Patient>(`/api/patients/${id}`), retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2 })
  const toggle = useMutation({
    mutationFn: () => post(`/api/patients/${id}/${q.data?.isArchived ? 'restore' : 'archive'}`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['patient', id] }); void qc.invalidateQueries({ queryKey: ['patients'] }) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const sexLabel = (s: string) => ({ Male: t('patients.male'), Female: t('patients.female'), Other: t('patients.other') }[s] ?? t('patients.unknown'))

  if (q.isLoading) return <Skeleton className="h-72" />
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
  const p = q.data
  return (
    <div>
      <Link to="/patients" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft size={14} /> {t('patients.title')}</Link>
      <PageHeader title={fullName(p)} subtitle={`${t('patients.card')} № ${p.number}`}
        actions={<>
          {p.isArchived && <Badge tone="warning">{t('patients.archived')}</Badge>}
          {can(P.appointmentsWrite) && !p.isArchived && <Button asChild variant="secondary"><Link to={`/schedule?new=1&patient=${p.id}`}><CalendarPlus size={16} /> {t('dashboard.newAppointment')}</Link></Button>}
          {can(P.patientsWrite) && <Button variant="secondary" onClick={() => setEditing(true)}><Pencil size={16} /> {t('patients.edit')}</Button>}
          {can(P.patientsWrite) && <Button variant="ghost" loading={toggle.isPending} onClick={() => toggle.mutate()}>{p.isArchived ? <ArchiveRestore size={16} /> : <Archive size={16} />} {p.isArchived ? t('patients.restore') : t('patients.archive')}</Button>}
        </>} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5"><h2 className="mb-1 font-semibold">{t('patients.details')}</h2>
          <dl className="divide-y divide-line">
            <Row k={t('patients.birthDate')} v={p.birthDate ? new Date(p.birthDate).toLocaleDateString(i18n.language) : null} />
            <Row k={t('patients.sex')} v={sexLabel(p.sex)} />
            <Row k={t('patients.created')} v={new Date(p.createdAt).toLocaleDateString(i18n.language)} />
          </dl></Card>
        <Card className="p-5"><h2 className="mb-1 font-semibold">{t('patients.contact')}</h2>
          <dl className="divide-y divide-line"><Row k={t('patients.phone')} v={p.phone} /><Row k={t('patients.email')} v={p.email} /><Row k={t('patients.address')} v={p.address} /></dl></Card>
        {p.note && <Card className="p-5 md:col-span-2"><h2 className="mb-2 font-semibold">{t('patients.note')}</h2><p className="whitespace-pre-wrap text-sm">{p.note}</p></Card>}
      </div>
      {can(P.clinicalRead) && <HealthHistory patientId={p.id} />}
      {can(P.clinicalRead) && <ToothChart patientId={p.id} />}
      {can(P.clinicalRead) && <TreatmentPlans patientId={p.id} />}
      {can(P.clinicalRead) && <MedicalRecords patientId={p.id} />}
      {can(P.clinicalRead) && <PatientFiles patientId={p.id} />}
      {can(P.financeRead) && <Invoices patientId={p.id} />}
      <PatientFormDialog open={editing} onOpenChange={setEditing} patient={p} />
    </div>
  )
}
