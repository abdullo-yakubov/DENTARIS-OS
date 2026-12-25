import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ClipboardCheck, Plus, Trash2 } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, ErrorState, Field, Input, Skeleton } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { api, get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { EmptyLine } from '@/features/patients/EmptyLine'
import type { TreatmentPlan } from '@/lib/types'
import { intlLocale } from '@/lib/format'

const TONE = { Draft: 'neutral', Proposed: 'blue', Accepted: 'brand', Declined: 'danger', Completed: 'success' } as const
type Dlg = { kind: 'plan' } | { kind: 'item' | 'accept' | 'decline'; plan: TreatmentPlan } | null

/** Treatment plans with recorded patient consent. After acceptance the items and prices are frozen (server-enforced). */
export function TreatmentPlans({ patientId }: { patientId: string }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast(); const qc = useQueryClient()
  const base = `/api/patients/${patientId}/plans`
  const key = ['plans', patientId]
  const write = can(P.clinicalWrite)
  const [dlg, setDlg] = useState<Dlg>(null)
  const [f, setF] = useState({ title: '', description: '', tooth: '', price: '', who: '', reason: '' })
  const q = useQuery({ queryKey: key, queryFn: () => get<TreatmentPlan[]>(base) })
  const onError = (e: unknown) => toast.error(errorMessage(e, t))
  const refresh = () => void qc.invalidateQueries({ queryKey: key })
  const act = useMutation({ mutationFn: (p: { method?: string; url: string; body?: unknown }) => api(p.method ?? 'POST', p.url, p.body ?? {}), onSuccess: refresh, onError })
  const submit = useMutation({
    mutationFn: async () => {
      if (!dlg) return
      if (dlg.kind === 'plan') return post(base, { title: f.title })
      if (dlg.kind === 'item') return post(`${base}/${dlg.plan.id}/items`, { description: f.description, tooth: f.tooth ? Number(f.tooth) : null, price: Number(f.price || 0) })
      if (dlg.kind === 'accept') return post(`${base}/${dlg.plan.id}/accept`, { consentGivenBy: f.who })
      return post(`${base}/${dlg.plan.id}/decline`, { reason: f.reason })
    },
    onSuccess: () => { refresh(); setDlg(null) }, onError,
  })
  const open = (d: Dlg) => { setF({ title: '', description: '', tooth: '', price: '', who: '', reason: '' }); setDlg(d) }
  const money = (n: number) => n.toLocaleString(intlLocale(i18n.language), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const Footer = <div className="flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap"><Button type="button" variant="ghost" onClick={() => setDlg(null)}>{t('common.cancel')}</Button><Button type="submit" loading={submit.isPending}>{t('plans.confirm')}</Button></div>
  const on = (e: React.FormEvent) => { e.preventDefault(); submit.mutate() }

  return (
    <Card className="mt-4 p-5 [&_button]:whitespace-nowrap">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><ClipboardCheck size={18} className="icon-anim" /> {t('plans.title')}</h2>
        {write && <Button size="sm" className="h-11 whitespace-nowrap" onClick={() => open({ kind: 'plan' })}><Plus size={16} /> {t('plans.new')}</Button>}
      </div>
      {q.isLoading ? <Skeleton className="h-16 w-full" />
        : q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data?.length ? <EmptyLine text={t('plans.empty')} />
        : <div className="grid gap-3">{q.data.map((p) => (
            <div key={p.id} className="rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><span className="font-medium">{p.title}</span> <Badge tone={TONE[p.status as keyof typeof TONE] ?? 'neutral'}>{t(`plans.status.${p.status}`)}</Badge></div>
                <span className="font-semibold tabular-nums">{money(p.total)}</span>
              </div>
              <ul className="mt-2 divide-y divide-line text-sm">
                {p.items.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span className={i.doneAt ? 'text-muted line-through' : ''}>{i.tooth ? `${i.tooth} · ` : ''}{i.description}</span>
                    <span className="flex items-center gap-2 tabular-nums">{money(i.price)}
                      {write && p.status === 'Draft' && <Button size="sm" variant="ghost" aria-label={t('plans.remove')} onClick={() => act.mutate({ method: 'DELETE', url: `${base}/${p.id}/items/${i.id}` })}><Trash2 size={14} /></Button>}
                      {write && p.status === 'Accepted' && !i.doneAt && <Button size="sm" variant="ghost" onClick={() => act.mutate({ url: `${base}/${p.id}/items/${i.id}/complete` })}><Check size={14} /> {t('plans.done')}</Button>}
                    </span>
                  </li>))}
              </ul>
              {p.consentGivenBy && <p className="mt-2 text-xs text-muted">{t('plans.consent', { who: p.consentGivenBy, date: new Date(p.consentAt!).toLocaleString(intlLocale(i18n.language)) })}</p>}
              {p.declineReason && <p className="mt-2 text-xs text-muted">{t('plans.declined', { reason: p.declineReason })}</p>}
              {write && (
                <div className="mt-2 flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap">
                  {p.status === 'Draft' && <Button size="sm" variant="ghost" onClick={() => open({ kind: 'item', plan: p })}><Plus size={14} /> {t('plans.addItem')}</Button>}
                  {p.status === 'Draft' && <Button size="sm" disabled={!p.items.length} onClick={() => act.mutate({ url: `${base}/${p.id}/propose` })}>{t('plans.propose')}</Button>}
                  {p.status === 'Proposed' && <Button size="sm" variant="ghost" onClick={() => act.mutate({ url: `${base}/${p.id}/reopen` })}>{t('plans.reopen')}</Button>}
                  {p.status === 'Proposed' && <Button size="sm" variant="ghost" onClick={() => open({ kind: 'decline', plan: p })}>{t('plans.decline')}</Button>}
                  {p.status === 'Proposed' && <Button size="sm" onClick={() => open({ kind: 'accept', plan: p })}>{t('plans.accept')}</Button>}
                </div>)}
            </div>))}</div>}
      <p className="mt-3 text-xs text-muted">{t('plans.note')}</p>
      <Modal open={dlg?.kind === 'plan'} onOpenChange={(o) => { if (!o) setDlg(null) }} title={t('plans.new')}>
        <form className="grid gap-3" onSubmit={on}>
          <Field label={t('plans.titleLabel')}>{(a) => <Input {...a} required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>{Footer}
        </form>
      </Modal>
      <Modal open={dlg?.kind === 'item'} onOpenChange={(o) => { if (!o) setDlg(null) }} title={t('plans.addItem')}>
        <form className="grid gap-3" onSubmit={on}>
          <Field label={t('plans.description')}>{(a) => <Input {...a} required maxLength={300} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
          <Field label={t('plans.tooth')}>{(a) => <Input {...a} type="number" min="11" max="85" value={f.tooth} onChange={(e) => setF({ ...f, tooth: e.target.value })} />}</Field>
          <Field label={t('plans.price')}>{(a) => <Input {...a} required type="number" min="0" step="0.01" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />}</Field>{Footer}
        </form>
      </Modal>
      <Modal open={dlg?.kind === 'accept'} onOpenChange={(o) => { if (!o) setDlg(null) }} title={t('plans.accept')} description={t('plans.acceptHint')}>
        <form className="grid gap-3" onSubmit={on}>
          <Field label={t('plans.consentBy')}>{(a) => <Input {...a} required maxLength={200} value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })} />}</Field>{Footer}
        </form>
      </Modal>
      <Modal open={dlg?.kind === 'decline'} onOpenChange={(o) => { if (!o) setDlg(null) }} title={t('plans.decline')}>
        <form className="grid gap-3" onSubmit={on}>
          <Field label={t('plans.reason')}>{(a) => <Input {...a} required maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />}</Field>{Footer}
        </form>
      </Modal>
    </Card>
  )
}
