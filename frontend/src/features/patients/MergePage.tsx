import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight } from '@/components/icons'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Skeleton, Textarea } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { intlLocale } from '@/lib/format'
import type { Paged, Patient } from '@/lib/types'
import { fullName } from '@/lib/utils'
import { MergeCompareView } from './MergeCompareView'
import type { MergeCandidate, MergeCard, MergeRecord } from './mergeModel'

const PAGE_SIZE = 10
const TABS = ['candidates', 'history'] as const

export function MergePage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<(typeof TABS)[number]>('candidates')
  const [pair, setPair] = useState<{ master: string; merged: string } | null>(null)
  return (
    <div className="space-y-4">
      <PageHeader title={t('merge.title')} subtitle={t('merge.subtitle')}
        actions={<Button asChild variant="ghost"><Link to="/patients"><ArrowLeft size={16} /> {t('merge.back')}</Link></Button>} />
      {pair ? <MergeCompareView ids={pair} onSwap={() => setPair({ master: pair.merged, merged: pair.master })} onClose={() => setPair(null)} /> : (
        <>
          <div role="group" aria-label={t('merge.tabs.label')} className="flex gap-2">
            {TABS.map((x) => <Button key={x} size="sm" variant={tab === x ? 'primary' : 'secondary'} aria-pressed={tab === x} onClick={() => setTab(x)}>{t(`merge.tabs.${x}`)}</Button>)}
          </div>
          {tab === 'candidates' ? <><Candidates onCompare={setPair} /><ManualPair onCompare={setPair} /></> : <History />}
        </>
      )}
    </div>
  )
}

type OnCompare = (pair: { master: string; merged: string }) => void

/** The older card is proposed as the main one; the user can swap on the comparison screen. */
const proposal = (a: MergeCard, b: MergeCard) => (a.createdAt <= b.createdAt ? { master: a.id, merged: b.id } : { master: b.id, merged: a.id })

function Pager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const { t } = useTranslation()
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  if (pages === 1 && page === 1) return null
  return (
    <div className="flex items-center justify-between text-sm text-muted">
      <span>{t('common.page')} {page} {t('common.of')} {pages}</span>
      <div className="flex gap-1">
        <Button variant="ghost" size="sm" aria-label={t('common.prev')} disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={16} /></Button>
        <Button variant="ghost" size="sm" aria-label={t('common.next')} disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight size={16} /></Button>
      </div>
    </div>
  )
}

function Candidates({ onCompare }: { onCompare: OnCompare }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const q = useQuery({ queryKey: ['merge-candidates', page], queryFn: () => get<Paged<MergeCandidate>>(`/api/patients/merge/candidates?page=${page}&pageSize=${PAGE_SIZE}`) })
  const dismiss = useMutation({
    mutationFn: (c: MergeCandidate) => post('/api/patients/merge/dismiss', { patientAId: c.first.id, patientBId: c.second.id }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['merge-candidates'] }); toast.success(t('merge.dismissed')) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  if (q.isLoading) return <Skeleton className="h-40 w-full" />
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
  const summary = (c: MergeCard) => (
    <div className="min-w-0">
      <p className="break-words font-medium">{fullName(c)} {c.isArchived && <Badge tone="warning">{t('patients.archived')}</Badge>}</p>
      <p className="text-xs text-muted">№ {c.number} · {c.birthDate ? new Date(c.birthDate).toLocaleDateString(intlLocale(i18n.language)) : '—'} · {c.phone ?? '—'}</p>
    </div>
  )
  return (
    <div className="space-y-3">
      {q.data.items.length === 0 && <Card><EmptyState title={t('merge.candidatesEmpty')} hint={t('merge.candidatesHint')}
        action={page > 1 ? <Button variant="ghost" onClick={() => setPage(1)}>{t('common.back')}</Button> : undefined} /></Card>}
      {q.data.items.map((c) => (
        <Card key={`${c.first.id}:${c.second.id}`} className="p-4">
          <div className="grid gap-3 sm:grid-cols-2">{summary(c.first)}{summary(c.second)}</div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge tone="brand">{t('merge.score', { score: c.score })}</Badge>
            {c.reasons.map((r) => <Badge key={r.code} tone={r.points < 0 ? 'warning' : 'neutral'}>{t(`merge.reasons.${r.code}`)}</Badge>)}
            <span className="flex-1" />
            <Button size="sm" variant="ghost" disabled={dismiss.isPending} onClick={() => dismiss.mutate(c)}>{t('merge.dismiss')}</Button>
            <Button size="sm" onClick={() => onCompare(proposal(c.first, c.second))}>{t('merge.compare')}</Button>
          </div>
        </Card>
      ))}
      <Pager page={page} total={q.data.total} onPage={setPage} />
    </div>
  )
}

function ManualPair({ onCompare }: { onCompare: OnCompare }) {
  const { t } = useTranslation()
  const [first, setFirst] = useState<Patient | null>(null)
  const [second, setSecond] = useState<Patient | null>(null)
  return (
    <Card className="p-4">
      <h2 className="mb-3 font-semibold">{t('merge.manual')}</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <PatientPicker label={t('merge.firstCard')} value={first} exclude={second?.id} onChange={setFirst} />
        <PatientPicker label={t('merge.secondCard')} value={second} exclude={first?.id} onChange={setSecond} />
      </div>
      <div className="mt-3 flex justify-end">
        <Button disabled={!first || !second} onClick={() => { if (first && second) onCompare({ master: first.id, merged: second.id }) }}>{t('merge.compare')}</Button>
      </div>
    </Card>
  )
}

function PatientPicker({ label, value, exclude, onChange }: { label: string; value: Patient | null; exclude: string | undefined; onChange: (p: Patient | null) => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => { const h = setTimeout(() => setTerm(text.trim()), 250); return () => clearTimeout(h) }, [text])
  const q = useQuery({
    queryKey: ['merge-pick', term],
    enabled: !value && term.length >= 2,
    queryFn: () => get<Paged<Patient>>(`/api/patients?q=${encodeURIComponent(term)}&page=1&pageSize=8&archived=false`),
  })
  if (value) return (
    <div className="text-sm">
      <p className="font-medium">{label}</p>
      <p className="mt-1 break-words">{fullName(value)} · № {value.number}</p>
      <Button size="sm" variant="ghost" onClick={() => onChange(null)}>{t('merge.change')}</Button>
    </div>
  )
  const items = (q.data?.items ?? []).filter((p) => p.id !== exclude)
  return (
    <div>
      <Field label={label}>{(a) => <Input {...a} value={text} placeholder={t('merge.findPatient')} onChange={(e) => setText(e.target.value)} />}</Field>
      {q.isError && <p role="alert" className="mt-1 text-sm text-danger">{errorMessage(q.error, t)}</p>}
      {q.isFetching && <p className="mt-1 text-sm text-muted">{t('common.loading')}</p>}
      {q.data && !items.length && <p className="mt-1 text-sm text-muted">{t('merge.noResults')}</p>}
      <ul className="mt-1">
        {items.map((p) => (
          <li key={p.id}><button type="button" className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2" onClick={() => { onChange(p); setText('') }}>{fullName(p)} · № {p.number}</button></li>
        ))}
      </ul>
    </div>
  )
}

function History() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [undoing, setUndoing] = useState<MergeRecord | null>(null)
  const [reason, setReason] = useState('')
  const q = useQuery({ queryKey: ['merge-history', page], queryFn: () => get<Paged<MergeRecord>>(`/api/patients/merge/history?page=${page}&pageSize=${PAGE_SIZE}`) })
  const close = () => { setUndoing(null); setReason('') }
  const undo = useMutation({
    mutationFn: (id: string) => post(`/api/patients/merge/${id}/undo`, { reason: reason.trim() }),
    onSuccess: () => { void qc.invalidateQueries(); toast.success(t('merge.undoDone')); close() },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const when = (value: string) => new Date(value).toLocaleString(intlLocale(i18n.language))
  if (q.isLoading) return <Skeleton className="h-40 w-full" />
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
  return (
    <div className="space-y-3">
      {q.data.items.length === 0 && <Card><EmptyState title={t('merge.historyEmpty')} /></Card>}
      {q.data.items.map((m) => (
        <Card key={m.id} className="p-4 text-sm">
          <p className="break-words font-medium">{t('merge.historyRow', { merged: m.mergedNumber, mergedName: m.mergedName, master: m.masterNumber, masterName: m.masterName })}</p>
          <p className="text-xs text-muted">{t('merge.by', { user: m.mergedBy, date: when(m.mergedAt) })} · {t('merge.moved', { count: m.movedRows })}</p>
          <p className="mt-1 break-words">{m.reason}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="ghost"><Link to={`/patients/${m.masterId}`}>{t('merge.openCard')}</Link></Button>
            {m.undoneAt
              ? <span className="text-muted">{t('merge.undone', { date: when(m.undoneAt), reason: m.undoReason })}</span>
              : <Button size="sm" variant="secondary" onClick={() => setUndoing(m)}>{t('merge.undo')}</Button>}
          </div>
        </Card>
      ))}
      <Pager page={page} total={q.data.total} onPage={setPage} />
      <Modal open={!!undoing} onOpenChange={(o) => { if (!o) close() }} title={t('merge.undo')} description={t('merge.undoHint')}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (undoing && reason.trim()) undo.mutate(undoing.id) }}>
          <Field label={t('merge.undoReason')} error={fieldErrors(undo.error).reason}>{(a) => <Textarea {...a} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>{t('common.cancel')}</Button>
            <Button type="submit" variant="danger" loading={undo.isPending} disabled={!reason.trim()}>{t('merge.undo')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
