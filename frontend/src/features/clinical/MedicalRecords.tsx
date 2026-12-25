import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FilePlus2 } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, ErrorState, Field, Input, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { AssistantPanel } from '@/features/ai/AssistantPanel'
import { DictationButton } from '@/features/ai/DictationButton'
import { appendDictation } from '@/features/ai/dictation'
import { get, post, put } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { EmptyLine } from '@/features/patients/EmptyLine'
import type { MedicalRecord, MedicalRecordSummary, RecordStatus, RecordType } from '@/lib/types'
import { intlLocale } from '@/lib/format'

const TYPES: RecordType[] = ['Anamnesis', 'Examination', 'TreatmentProtocol', 'Consent', 'Recommendation', 'Note']
const TONE: Record<RecordStatus, 'neutral' | 'warning' | 'success' | 'blue'> = { Draft: 'warning', Approved: 'success', Amended: 'blue', Archived: 'neutral' }
type Mode = 'view' | 'edit' | 'amend' | 'archive'

export function MedicalRecords({ patientId }: { patientId: string }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const [creating, setCreating] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const q = useQuery({ queryKey: ['records', patientId], queryFn: () => get<MedicalRecordSummary[]>(`/api/patients/${patientId}/records`) })
  const fmt = (d: string) => new Date(d).toLocaleString(intlLocale(i18n.language))

  return (
    <Card className="mt-4 p-5 [&_button]:whitespace-nowrap">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('records.title')}</h2>
        {can(P.clinicalWrite) && <Button size="sm" className="h-11 whitespace-nowrap" onClick={() => setCreating(true)}><FilePlus2 size={16} /> {t('records.new')}</Button>}
      </div>
      {q.isLoading ? <Skeleton className="h-20 w-full" />
        : q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data?.length ? <EmptyLine text={t('records.empty')} />
        : <ul className="divide-y divide-line">
            {q.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <span className="font-medium">{r.title}</span>{' '}
                  <Badge tone={TONE[r.status]}>{t(`records.statuses.${r.status}`)}</Badge>
                  <p className="text-xs text-muted">{t(`records.types.${r.type}`)} · {t('records.version')} {r.currentVersion} · {fmt(r.updatedAt)}</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setOpenId(r.id)}>{t('records.open')}</Button>
              </li>
            ))}
          </ul>}
      <CreateDialog patientId={patientId} open={creating} onOpenChange={setCreating} onCreated={setOpenId} />
      {openId && <RecordDialog patientId={patientId} id={openId} onClose={() => setOpenId(null)} />}
    </Card>
  )
}

function CreateDialog({ patientId, open, onOpenChange, onCreated }: { patientId: string; open: boolean; onOpenChange: (o: boolean) => void; onCreated: (id: string) => void }) {
  const { t } = useTranslation()
  const toast = useToast(); const qc = useQueryClient()
  const [type, setType] = useState<RecordType>('Examination'); const [title, setTitle] = useState(''); const [content, setContent] = useState('')
  const m = useMutation({
    mutationFn: () => post<MedicalRecord>(`/api/patients/${patientId}/records`, { type, title, content }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ['records', patientId] }); setTitle(''); setContent(''); onOpenChange(false); onCreated(r.id) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('records.new')}>
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <Field label={t('records.recType')}>{(a) => <Select {...a} value={type} onChange={(e) => setType(e.target.value as RecordType)}>{TYPES.map((x) => <option key={x} value={x}>{t(`records.types.${x}`)}</option>)}</Select>}</Field>
        <Field label={t('records.recTitle')}>{(a) => <Input {...a} required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label={t('records.content')}>{(a) => <Textarea {...a} rows={6} value={content} onChange={(e) => setContent(e.target.value)} />}</Field>
        <DictationButton onText={(chunk) => setContent((current) => appendDictation(current, chunk))} />
        <AssistantPanel text={content} onInsert={setContent} />
        <div className="flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button><Button type="submit" loading={m.isPending}>{t('common.create')}</Button></div>
      </form>
    </Modal>
  )
}

function RecordDialog({ patientId, id, onClose }: { patientId: string; id: string; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth(); const toast = useToast(); const qc = useQueryClient()
  const [mode, setMode] = useState<Mode>('view')
  const [title, setTitle] = useState(''); const [content, setContent] = useState(''); const [reason, setReason] = useState('')
  const base = `/api/patients/${patientId}/records/${id}`
  const q = useQuery({ queryKey: ['record', id], queryFn: () => get<MedicalRecord>(base) })
  const done = () => { setMode('view'); setReason(''); void qc.invalidateQueries({ queryKey: ['record', id] }); void qc.invalidateQueries({ queryKey: ['records', patientId] }) }
  const opts = { onSuccess: done, onError: (e: unknown) => toast.error(errorMessage(e, t)) }
  const edit = useMutation({ mutationFn: () => put(base, { title, content }), ...opts })
  const approve = useMutation({ mutationFn: () => post(`${base}/approve`), ...opts })
  const amend = useMutation({ mutationFn: () => post(`${base}/amend`, { title, content, reason }), ...opts })
  const archive = useMutation({ mutationFn: () => post(`${base}/archive`, { reason }), ...opts })

  const r = q.data
  const cur = r?.versions.find((v) => v.number === r.currentVersion)
  const canWrite = can(P.clinicalWrite)
  const start = (m: Mode) => { setTitle(cur?.title ?? ''); setContent(cur?.content ?? ''); setReason(''); setMode(m) }
  const fmt = (d: string) => new Date(d).toLocaleString(intlLocale(i18n.language))

  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={cur?.title ?? t('records.title')} description={r ? `${t(`records.types.${r.type}`)} · ${t(`records.statuses.${r.status}`)}` : undefined}>
      {q.isLoading ? <Skeleton className="h-32 w-full" /> : q.isError || !r || !cur ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : (
        <div className="grid gap-4">
          {mode === 'view' && <>
            <p className="whitespace-pre-wrap rounded-md bg-surface-2 p-3 text-sm">{cur.content || '—'}</p>
            {r.status !== 'Draft' && <p className="text-xs text-muted">{t('records.approvedNote')}</p>}
            {r.archiveReason && <p className="text-sm"><b>{t('records.archiveReason')}:</b> {r.archiveReason}</p>}
            {canWrite && r.status !== 'Archived' && (
              <div className="flex flex-wrap gap-2 [&>button]:whitespace-nowrap">
                {r.status === 'Draft' && <>
                  <Button variant="secondary" onClick={() => start('edit')}>{t('records.edit')}</Button>
                  <Button loading={approve.isPending} onClick={() => approve.mutate()}>{t('records.approve')}</Button>
                </>}
                {r.status !== 'Draft' && <Button variant="secondary" onClick={() => start('amend')}>{t('records.amend')}</Button>}
                <Button variant="ghost" onClick={() => start('archive')}>{t('records.archive')}</Button>
              </div>)}
            <div>
              <h3 className="mb-1 text-sm font-semibold">{t('records.versions')}</h3>
              <ol className="divide-y divide-line text-sm">
                {[...r.versions].sort((a, b) => b.number - a.number).map((v) => (
                  <li key={v.number} className="py-2">
                    <span className="font-medium">{t('records.version')} {v.number}</span> <Badge tone={v.state === 'Approved' ? 'success' : 'warning'}>{t(`records.statuses.${v.state}`)}</Badge>
                    <p className="text-xs text-muted">{fmt(v.createdAt)}{v.approvedAt && <> · {t('records.approvedAt')} {fmt(v.approvedAt)}</>}</p>
                    {v.reason && <p className="text-xs">{t('records.reason')}: {v.reason}</p>}
                  </li>))}
              </ol>
            </div>
          </>}
          {(mode === 'edit' || mode === 'amend') && (
            <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); (mode === 'edit' ? edit : amend).mutate() }}>
              <Field label={t('records.recTitle')}>{(a) => <Input {...a} required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
              <Field label={t('records.content')}>{(a) => <Textarea {...a} rows={8} value={content} onChange={(e) => setContent(e.target.value)} />}</Field>
              <DictationButton onText={(chunk) => setContent((current) => appendDictation(current, chunk))} />
              {mode === 'edit' && r.status === 'Draft' && <AssistantPanel text={content} onInsert={setContent} />}
              {mode === 'amend' && <Field label={t('records.reason')}>{(a) => <Input {...a} required value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>}
              <div className="flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap"><Button type="button" variant="ghost" onClick={() => setMode('view')}>{t('common.cancel')}</Button><Button type="submit" loading={edit.isPending || amend.isPending}>{t('common.save')}</Button></div>
            </form>)}
          {mode === 'archive' && (
            <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); archive.mutate() }}>
              <Field label={t('records.archiveReason')}>{(a) => <Input {...a} required value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
              <div className="flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap"><Button type="button" variant="ghost" onClick={() => setMode('view')}>{t('common.cancel')}</Button><Button type="submit" loading={archive.isPending}>{t('records.archive')}</Button></div>
            </form>)}
        </div>)}
    </Modal>
  )
}
