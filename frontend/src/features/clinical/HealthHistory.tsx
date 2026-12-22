import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, HeartPulse, Pill, Plus, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { HealthItem } from '@/lib/types'

const KINDS = ['Allergy', 'Condition', 'Contraindication', 'Medication'] as const
const SEVERITIES = ['Mild', 'Moderate', 'Severe'] as const
const ICON = { Allergy: AlertTriangle, Condition: HeartPulse, Contraindication: ShieldAlert, Medication: Pill } as const
const TONE = { Mild: 'neutral', Moderate: 'warning', Severe: 'danger' } as const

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
  const severeAllergies = (q.data ?? []).filter((h) => h.kind === 'Allergy' && h.severity === 'Severe')

  return (
    <Card className="mt-4 p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t('health.title')}</h2>
        {can(P.clinicalWrite) && <Button size="sm" onClick={() => setAdding(true)}><Plus size={16} /> {t('health.add')}</Button>}
      </div>
      {severeAllergies.length > 0 && (
        <div role="alert" className="mb-3 flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm font-medium text-red-700 dark:text-red-300">
          <AlertTriangle size={16} className="icon-anim" /> {t('health.severeAlert')}: {severeAllergies.map((h) => h.name).join(', ')}
        </div>
      )}
      {q.isLoading ? <Skeleton className="h-16 w-full" />
        : q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data?.length ? <EmptyState title={t('health.empty')} />
        : <ul className="divide-y divide-line">
            {q.data.map((h) => { const Icon = ICON[h.kind as keyof typeof ICON] ?? HeartPulse; return (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="icon-chip mt-0.5"><Icon size={16} /></span>
                  <div className="min-w-0">
                    <span className="font-medium">{h.name}</span>{' '}
                    <Badge tone="neutral">{t(`health.kind.${h.kind}`)}</Badge>{' '}
                    <Badge tone={TONE[h.severity as keyof typeof TONE] ?? 'neutral'}>{t(`health.severity.${h.severity}`)}</Badge>
                    <p className="text-xs text-muted">{new Date(h.recordedAt).toLocaleDateString(i18n.language)}{h.note ? ` · ${h.note}` : ''}</p>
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
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setAdding(false)}>{t('common.cancel')}</Button><Button type="submit" loading={add.isPending}>{t('health.add')}</Button></div>
        </form>
      </Modal>
      <Modal open={!!closing} onOpenChange={(o) => { if (!o) setClosing(null) }} title={t('health.close')} description={closing?.name}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); close.mutate() }}>
          <Field label={t('health.reason')}>{(a) => <Input {...a} required value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setClosing(null)}>{t('common.cancel')}</Button><Button type="submit" loading={close.isPending}>{t('health.close')}</Button></div>
        </form>
      </Modal>
    </Card>
  )
}
