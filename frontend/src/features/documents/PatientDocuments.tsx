import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { FileSignatureIcon, Printer } from '@/components/icons'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, Card, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { EmptyLine } from '@/features/patients/EmptyLine'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { TreatmentPlan } from '@/lib/types'
import { isClinicalText, languageName, TEMPLATES_URL, templatesKey, type DocumentTemplate, type PatientDocument, type PatientDocumentDetail } from './types'
import { intlLocale } from '@/lib/format'

const TONE = { Draft: 'warning', Signed: 'success', Voided: 'danger' } as const
const PRINTABLE_PLANS = ['Proposed', 'Accepted', 'Completed']

/** Printed consents and documents of one patient. The server enforces every rule; this only hides what would be refused. */
export function PatientDocuments({ patientId, archived }: { patientId: string; archived: boolean }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast(); const qc = useQueryClient()
  const [issuing, setIssuing] = useState(false)
  const [signing, setSigning] = useState<PatientDocument | null>(null)
  const [voiding, setVoiding] = useState<PatientDocument | null>(null)
  const [signedBy, setSignedBy] = useState('')
  const [reason, setReason] = useState('')
  const [reissuing, setReissuing] = useState<PatientDocument | null>(null)
  const navigate = useNavigate()
  const key = ['documents', patientId]
  const q = useQuery({ queryKey: key, queryFn: () => get<PatientDocument[]>(`/api/patients/${patientId}/documents`) })
  const done = (message: string) => {
    void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ['document'] })
    toast.success(message)
  }
  const sign = useMutation({
    mutationFn: () => post<PatientDocument>(`/api/documents/${signing!.id}/sign`, { signedBy }),
    onSuccess: () => { done(t('documents.signedToast')); setSigning(null); setSignedBy('') },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const cancel = useMutation({
    mutationFn: () => post<PatientDocument>(`/api/documents/${voiding!.id}/void`, { reason }),
    onSuccess: () => { done(t('documents.voidedToast')); setVoiding(null); setReason('') },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const reissue = useMutation({
    mutationFn: () => post<PatientDocumentDetail>(`/api/documents/${reissuing!.id}/reissue`, { reason }),
    onSuccess: (d) => { done(t('documents.reissuedToast')); setReissuing(null); setReason(''); navigate(`/documents/${d.id}/print`) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const when = (value: string) => new Date(value).toLocaleString(intlLocale(i18n.language), { dateStyle: 'medium', timeStyle: 'short' })
  const write = can(P.patientsWrite)

  return (
    <Card className="mt-4 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('documents.title')}</h2>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" className="min-h-11" asChild><Link to="/documents">{t('documents.templates')}</Link></Button>
          {write && !archived && <Button size="sm" className="min-h-11 shrink-0 whitespace-nowrap" onClick={() => setIssuing(true)}><FileSignatureIcon size={16} /> {t('documents.issue')}</Button>}
        </div>
      </div>
      {q.isLoading ? <Skeleton className="h-16 w-full" />
        : q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data?.length ? <EmptyLine text={t('documents.empty')} />
        : <ul className="divide-y divide-line">
            {q.data.map((d) => {
              const readable = !d.needsClinical || can(P.clinicalRead)
              return (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div className="min-w-0">
                    <span className="break-words font-medium">{d.title}</span>{' '}
                    <Badge tone={TONE[d.status]}>{t(`documents.status.${d.status}`)}</Badge>{' '}
                    {!d.textApproved && d.status !== 'Voided' && <Badge tone="warning">{t('documents.notApproved')}</Badge>}
                    <p className="text-xs text-muted">{t(`documents.kind.${d.kind}`)} · {languageName(d.language)} · {when(d.createdAt)} · {d.createdByName}</p>
                    {d.signedBy && d.signedAt && <p className="text-xs text-muted">{t('documents.signedInfo', { name: d.signedBy, date: when(d.signedAt) })}</p>}
                    {d.voidedAt && <p className="break-words text-xs text-muted">{d.voidReason ? t('documents.voidedInfo', { date: when(d.voidedAt), reason: d.voidReason }) : t('documents.voidedOn', { date: when(d.voidedAt) })}</p>}
                    {d.replacesId && <p className="text-xs text-muted">{t('documents.replaces')}</p>}
                    {!readable && <p className="text-xs text-muted">{t('documents.clinicianOnly')}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {readable && <Button size="sm" variant="secondary" className="min-h-11" asChild>
                      <Link to={`/documents/${d.id}/print`} aria-label={`${t('documents.print')}: ${d.title}`}><Printer size={16} /> {t('documents.print')}</Link>
                    </Button>}
                    {write && readable && !archived && d.status === 'Draft' && d.textApproved &&
                      <Button size="sm" variant="secondary" className="min-h-11" onClick={() => { setSignedBy(''); setSigning(d) }}>{t('documents.sign')}</Button>}
                    {write && readable && !archived && d.canReissue &&
                      <Button size="sm" variant="secondary" className="min-h-11" onClick={() => { setReason(''); setReissuing(d) }}>{t('documents.reissue')}</Button>}
                    {write && d.status !== 'Voided' &&
                      <Button size="sm" variant="ghost" className="min-h-11" onClick={() => { setReason(''); setVoiding(d) }}>{t('documents.void')}</Button>}
                  </div>
                </li>
              )
            })}
          </ul>}
      <p className="mt-3 text-xs text-muted">{t('documents.note')}</p>

      {issuing && <IssueDialog patientId={patientId} onClose={() => setIssuing(false)} />}
      <Modal open={!!signing} onOpenChange={(o) => { if (!o) setSigning(null) }} title={t('documents.sign')} description={signing?.title}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); sign.mutate() }}>
          <p className="text-sm text-muted">{t('documents.paperNote')}</p>
          <Field label={t('documents.signedBy')}>{(a) => <Input {...a} className="min-h-11" required maxLength={200} value={signedBy} onChange={(e) => setSignedBy(e.target.value)} />}</Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setSigning(null)}>{t('common.cancel')}</Button>
            <Button type="submit" className="min-h-11" loading={sign.isPending}>{t('documents.sign')}</Button>
          </div>
        </form>
      </Modal>
      <Modal open={!!reissuing} onOpenChange={(o) => { if (!o) setReissuing(null) }} title={t('documents.reissue')} description={reissuing?.title}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); reissue.mutate() }}>
          <p className="text-sm text-muted">{t('documents.reissueNote')}</p>
          <Field label={t('documents.reissueReason')}>{(a) => <Input {...a} className="min-h-11" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setReissuing(null)}>{t('common.cancel')}</Button>
            <Button type="submit" className="min-h-11" loading={reissue.isPending}>{t('documents.reissue')}</Button>
          </div>
        </form>
      </Modal>
      <Modal open={!!voiding} onOpenChange={(o) => { if (!o) setVoiding(null) }} title={t('documents.void')} description={voiding?.title}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); cancel.mutate() }}>
          <p className="text-sm text-muted">{t('documents.voidNote')}</p>
          <Field label={t('documents.voidReason')}>{(a) => <Input {...a} className="min-h-11" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setVoiding(null)}>{t('common.cancel')}</Button>
            <Button type="submit" variant="danger" className="min-h-11" loading={cancel.isPending}>{t('documents.void')}</Button>
          </div>
        </form>
      </Modal>
    </Card>
  )
}

function IssueDialog({ patientId, onClose }: { patientId: string; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast(); const qc = useQueryClient(); const navigate = useNavigate()
  const clinical = can(P.clinicalRead)
  const [templateId, setTemplateId] = useState('')
  const [planId, setPlanId] = useState('')
  const templates = useQuery({ queryKey: [...templatesKey, false], queryFn: () => get<DocumentTemplate[]>(TEMPLATES_URL) })
  const plans = useQuery({ queryKey: ['plans', patientId], queryFn: () => get<TreatmentPlan[]>(`/api/patients/${patientId}/plans`), enabled: clinical })
  const issue = useMutation({
    mutationFn: () => post<PatientDocumentDetail>(`/api/patients/${patientId}/documents`, { templateId, planId: planId || null }),
    onSuccess: (d) => { void qc.invalidateQueries({ queryKey: ['documents', patientId] }); navigate(`/documents/${d.id}/print`) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const options = (templates.data ?? []).filter((x) => clinical || !isClinicalText(x.body))
  // Grouped by language, the interface language first.
  const languages = [...new Set(options.map((x) => x.language))].sort((a, b) => Number(b === i18n.language) - Number(a === i18n.language))
  const chosen = options.find((x) => x.id === templateId)
  const printable = (plans.data ?? []).filter((p) => PRINTABLE_PLANS.includes(p.status))

  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('documents.issue')}>
      {templates.isLoading ? <Skeleton className="h-24 w-full" />
        : templates.isError ? <ErrorState message={errorMessage(templates.error, t)} onRetry={() => void templates.refetch()} />
        : !options.length ? <EmptyLine text={t('documents.noTemplates')} action={<Button size="sm" variant="secondary" className="min-h-11" asChild><Link to="/documents">{t('documents.templates')}</Link></Button>} />
        : <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); issue.mutate() }}>
            <Field label={t('documents.template')}>{(a) =>
              <Select {...a} className="min-h-11" required value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                <option value="">{t('documents.chooseTemplate')}</option>
                {languages.map((code) => <optgroup key={code} label={languageName(code)}>
                  {options.filter((x) => x.language === code).map((x) => <option key={x.id} value={x.id}>{x.title}{x.isApproved ? '' : ` (${t('documents.notApproved')})`}</option>)}
                </optgroup>)}
              </Select>}
            </Field>
            {chosen && !chosen.isApproved && <p role="alert" className="text-sm text-warning">{t('documents.unapprovedWarning')}</p>}
            {clinical && <Field label={t('documents.plan')} hint={t('documents.planHint')} error={plans.isError ? errorMessage(plans.error, t) : undefined}>{(a) =>
              <Select {...a} className="min-h-11" value={planId} onChange={(e) => setPlanId(e.target.value)}>
                <option value="">{t('documents.noPlan')}</option>
                {printable.map((p) => <option key={p.id} value={p.id}>{p.title} · {t(`plans.status.${p.status}`)}</option>)}
              </Select>}
            </Field>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>{t('common.cancel')}</Button>
              <Button type="submit" className="min-h-11 whitespace-nowrap" disabled={!templateId} loading={issue.isPending}>{t('documents.issue')}</Button>
            </div>
          </form>}
    </Modal>
  )
}
