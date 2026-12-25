import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, HeartPulse, Pill, Plus, ShieldAlert } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { EmptyLine } from '@/features/patients/EmptyLine'
import type { HealthItem } from '@/lib/types'
import { intlLocale } from '@/lib/format'

const KINDS = ['Allergy', 'Condition', 'Contraindication', 'Medication'] as const
const SEVERITIES = ['Mild', 'Moderate', 'Severe'] as const
const ICON = { Allergy: AlertTriangle, Condition: HeartPulse, Contraindication: ShieldAlert, Medication: Pill } as const
const TONE = { Mild: 'neutral', Moderate: 'warning', Severe: 'danger' } as const

/** Active allergies and contraindications, shown above every tab. Shares the query with the history below. */
export function HealthAlerts({ patientId }: { patientId: string }) {
  const { t } = useTranslation()
  const q = useQuery({ queryKey: ['health', patientId], queryFn: () => get<HealthItem[]>(`/api/patients/${patientId}/health`) })
  if (q.isLoading) return <p className="mb-3 text-sm text-muted">{t('patientCard.alerts.loading')}</p>
  if (q.isError && !q.data) return (
    <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/40 px-3 py-2 text-sm">
      <p className="text-danger">{t('patientCard.alerts.failed')}</p>
      <Button variant="secondary" className="h-11" onClick={() => void q.refetch()}>{t('common.retry')}</Button>
    </div>
  )
  const alerts = (q.data ?? []).filter((h) => h.kind === 'Allergy' || h.kind === 'Contraindication')
  if (alerts.length === 0) return <p className="mb-3 text-sm text-muted">{t('patientCard.alerts.none')}</p>
  const severe = alerts.some((h) => h.severity === 'Severe')
  return (
    <section aria-label={t('patientCard.alerts.title')}
      className={`mb-3 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${severe ? 'border-danger/50 bg-danger/10' : 'border-warning/50 bg-warning/10'}`}>
      <AlertTriangle size={16} className={severe ? 'text-danger' : 'text-warning'} />
      <span className="font-semibold">{severe ? t('health.severeAlert') : t('patientCard.alerts.title')}:</span>
      <ul className="contents">
        {alerts.map((h) => (
          <li key={h.id} className="min-w-0 break-words">
            <Badge tone={h.severity === 'Severe' ? 'danger' : 'warning'}>{h.name} · {t(`health.severity.${h.severity}`)}</Badge>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Medical history: allergies, conditions, contraindications, medications. Append-only; entries are closed with a reason. */
export function HealthHistory({ patientId }: { patientId: string }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast(); const qc = useQueryClient()
  const key = ['health', patientId]
  const base = `/api/patients/${patientId}/health`
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ kind: 'Allergy', name: '', severity: 'Mild', note: '' })
  const [closing, setClosing] = useState<HealthItem | null>(null)
  const [reason, setReason] = useState('')
  const q = useQuery({ queryKey: key, queryFn: () => get<HealthItem[]>(base) })
  const add = useMutation({
    mutationFn: () => post(base, { ...form, note: form.note || null }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: key }); setAdding(false); setForm({ kind: 'Allergy', name: '', severity: 'Mild', note: '' }) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const close = useMutation({
    mutationFn: () => post(`${base}/${closing!.id}/resolve`, { reason }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: key }); setClosing(null); setReason('') },
    onError: (e) => toast.error(errorMessage(e, t)),
  })

  return (
    <Card className="mt-4 p-5 [&_button]:whitespace-nowrap">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('health.title')}</h2>
        {can(P.clinicalWrite) && <Button size="sm" className="h-11 whitespace-nowrap" onClick={() => setAdding(true)}><Plus size={16} /> {t('health.add')}</Button>}
      </div>
      {q.isLoading ? <Skeleton className="h-16 w-full" />
        : q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data?.length ? <EmptyLine text={t('health.empty')} />
        : <ul className="divide-y divide-line">
            {q.data.map((h) => { const Icon = ICON[h.kind as keyof typeof ICON] ?? HeartPulse; return (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="icon-chip mt-0.5"><Icon size={16} /></span>
                  <div className="min-w-0">
                    <span className="font-medium">{h.name}</span>{' '}
                    <Badge tone="neutral">{t(`health.kind.${h.kind}`)}</Badge>{' '}
                    <Badge tone={TONE[h.severity as keyof typeof TONE] ?? 'neutral'}>{t(`health.severity.${h.severity}`)}</Badge>
                    <p className="text-xs text-muted">{new Date(h.recordedAt).toLocaleDateString(intlLocale(i18n.language))}{h.note ? ` · ${h.note}` : ''}</p>
                  </div>
                </div>
                {can(P.clinicalWrite) && <Button size="sm" variant="ghost" onClick={() => setClosing(h)}>{t('health.close')}</Button>}
              </li>) })}
          </ul>}
      <p className="mt-3 text-xs text-muted">{t('health.note')}</p>
      <Modal open={adding} onOpenChange={setAdding} title={t('health.add')}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); add.mutate() }}>
          <Field label={t('health.kindLabel')}>{(a) => <Select {...a} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{KINDS.map((k) => <option key={k} value={k}>{t(`health.kind.${k}`)}</option>)}</Select>}</Field>
          <Field label={t('health.name')}>{(a) => <Input {...a} required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
          <Field label={t('health.severityLabel')}>{(a) => <Select {...a} value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>{SEVERITIES.map((s) => <option key={s} value={s}>{t(`health.severity.${s}`)}</option>)}</Select>}</Field>
          <Field label={t('health.noteLabel')}>{(a) => <Input {...a} maxLength={1000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />}</Field>
          <div className="flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap"><Button type="button" variant="ghost" onClick={() => setAdding(false)}>{t('common.cancel')}</Button><Button type="submit" loading={add.isPending}>{t('health.add')}</Button></div>
        </form>
      </Modal>
      <Modal open={!!closing} onOpenChange={(o) => { if (!o) setClosing(null) }} title={t('health.close')} description={closing?.name}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); close.mutate() }}>
          <Field label={t('health.reason')}>{(a) => <Input {...a} required value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <div className="flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap"><Button type="button" variant="ghost" onClick={() => setClosing(null)}>{t('common.cancel')}</Button><Button type="submit" loading={close.isPending}>{t('health.close')}</Button></div>
        </form>
      </Modal>
    </Card>
  )
}
