import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Paperclip, Pencil, Plus } from '@/components/icons'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { downloadFile, get, post, uploadFile } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { EmptyLine } from '@/features/patients/EmptyLine'
import { formatSize } from '@/features/patients/format'
import { intlLocale } from '@/lib/format'
import { ACCEPT, CATEGORIES, MAX_MB, type FileRecord, type Visit } from './patientFileModel'
import { DetailsDialog, Thumbnail, UploadDialog } from './PatientFileParts'

const GROUPS = ['none', 'category', 'tooth', 'visit'] as const
type Grouping = (typeof GROUPS)[number]
const THUMBNAIL_TYPES = ['image/png', 'image/jpeg', 'image/webp']

/** Protected attachments (imaging, scans, documents). Type and size are validated on the server; this UI only pre-checks size. */
export function PatientFiles({ patientId }: { patientId: string }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast(); const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [archiving, setArchiving] = useState<FileRecord | null>(null)
  const [editing, setEditing] = useState<FileRecord | null>(null)
  const [adding, setAdding] = useState(false)
  const [reason, setReason] = useState('')
  const [category, setCategory] = useState('')
  const [tooth, setTooth] = useState('')
  const [visit, setVisit] = useState('')
  const [grouping, setGrouping] = useState<Grouping>('none')
  const key = ['files', patientId]
  const base = `/api/patients/${patientId}/files`
  const q = useQuery({ queryKey: key, queryFn: () => get<FileRecord[]>(base) })
  const visits = useQuery({ queryKey: ['file-visits', patientId], queryFn: () => get<Visit[]>(`/api/patients/${patientId}/visits`) })
  const refresh = () => void qc.invalidateQueries({ queryKey: key })
  const upload = useMutation({
    mutationFn: (f: File) => uploadFile<FileRecord>(base, f),
    onSuccess: () => { refresh(); toast.success(t('files.uploaded')) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const archive = useMutation({
    mutationFn: () => post(`${base}/${archiving!.id}/archive`, { reason }),
    onSuccess: () => { refresh(); setArchiving(null); setReason('') },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const pick = (f: File | undefined) => {
    if (!f) return
    if (f.size > MAX_MB * 1048576) { toast.error(t('files.tooLarge', { mb: MAX_MB })); return }
    upload.mutate(f)
  }

  const files = q.data ?? []
  const visitLabel = (id: string) => {
    const found = visits.data?.find((v) => v.id === id)
    return t('fileinfo.visitGroup', { date: found ? new Date(found.startsAt).toLocaleDateString(intlLocale(i18n.language)) : '—' })
  }
  const teeth = [...new Set(files.flatMap((f) => (f.toothFdi === null ? [] : [f.toothFdi])))].sort((a, b) => a - b)
  const visitIds = [...new Set(files.flatMap((f) => (f.appointmentId ? [f.appointmentId] : [])))]
  const shown = files.filter((f) => (!category || f.category === category) && (!tooth || String(f.toothFdi) === tooth) && (!visit || f.appointmentId === visit))
  const groupName = (f: FileRecord) =>
    grouping === 'category' ? t(`fileinfo.categories.${f.category}`)
    : grouping === 'tooth' ? (f.toothFdi === null ? t('fileinfo.noTooth') : t('fileinfo.toothGroup', { tooth: f.toothFdi }))
    : grouping === 'visit' ? (f.appointmentId ? visitLabel(f.appointmentId) : t('fileinfo.noVisit'))
    : ''
  const groups = new Map<string, FileRecord[]>()
  for (const f of shown) {
    const name = groupName(f)
    groups.set(name, [...(groups.get(name) ?? []), f])
  }
  const reset = () => { setCategory(''); setTooth(''); setVisit('') }

  const row = (f: FileRecord) => (
    <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <div className="flex min-w-0 items-center gap-3">
        {THUMBNAIL_TYPES.includes(f.contentType) && <Thumbnail fileId={f.id} url={`${base}/${f.id}/content?preview=true`} />}
        <div className="min-w-0">
          <span className="break-all font-medium">{f.fileName}</span>{' '}
          <Badge tone="neutral">{f.contentType}</Badge>{' '}
          {f.category !== 'Other' && <Badge tone="blue">{t(`fileinfo.categories.${f.category}`)}</Badge>}{' '}
          {f.toothFdi !== null && <Badge tone="brand">{t('fileinfo.toothGroup', { tooth: f.toothFdi })}</Badge>}
          {f.description && <p className="break-words text-xs">{f.description}</p>}
          <p className="text-xs text-muted">
            {formatSize(f.sizeBytes, i18n.language)} · {new Date(f.createdAt).toLocaleString(intlLocale(i18n.language))}
            {f.takenOn && ` · ${t('fileinfo.takenOn')}: ${new Date(f.takenOn).toLocaleDateString(intlLocale(i18n.language))}`}
            {f.appointmentId && ` · ${visitLabel(f.appointmentId)}`}
            {` · ${t(`fileinfo.scan.${f.scanStatus}`)}`}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" aria-label={`${t('files.download')}: ${f.fileName}`}
          onClick={() => void downloadFile(`${base}/${f.id}/content`, f.fileName).catch((e: unknown) => toast.error(errorMessage(e, t)))}><Download size={16} /> {t('files.download')}</Button>
        {can(P.clinicalWrite) && <>
          <Button size="sm" variant="ghost" aria-label={t('fileinfo.editLabel', { name: f.fileName })} onClick={() => setEditing(f)}><Pencil size={16} /> {t('fileinfo.edit')}</Button>
          <Button size="sm" variant="ghost" onClick={() => setArchiving(f)}>{t('files.archive')}</Button>
        </>}
      </div>
    </li>
  )

  return (
    <Card className="mt-4 p-5 [&_button]:whitespace-nowrap">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('files.title')}</h2>
        {can(P.clinicalWrite) && <div className="flex flex-wrap gap-2">
          <input ref={input} type="file" className="sr-only" aria-label={t('files.choose')} accept={ACCEPT}
            onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
          <Button size="sm" variant="secondary" className="h-11" onClick={() => setAdding(true)}><Plus size={16} /> {t('fileinfo.add')}</Button>
          <Button size="sm" className="h-11 max-w-full whitespace-nowrap" loading={upload.isPending} onClick={() => input.current?.click()}><Paperclip size={16} /> {t('files.upload')}</Button>
        </div>}
      </div>
      {files.length > 1 && (
        <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t('fileinfo.filterCategory')}>{(a) => (
            <Select {...a} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">{t('fileinfo.all')}</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(`fileinfo.categories.${c}`)}</option>)}
            </Select>)}
          </Field>
          <Field label={t('fileinfo.filterTooth')}>{(a) => (
            <Select {...a} value={tooth} onChange={(e) => setTooth(e.target.value)}>
              <option value="">{t('fileinfo.all')}</option>
              {teeth.map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>)}
          </Field>
          <Field label={t('fileinfo.filterVisit')}>{(a) => (
            <Select {...a} value={visit} onChange={(e) => setVisit(e.target.value)}>
              <option value="">{t('fileinfo.all')}</option>
              {visitIds.map((id) => <option key={id} value={id}>{visitLabel(id)}</option>)}
            </Select>)}
          </Field>
          <Field label={t('fileinfo.group')}>{(a) => (
            <Select {...a} value={grouping} onChange={(e) => setGrouping(e.target.value as Grouping)}>
              {GROUPS.map((g) => <option key={g} value={g}>{t(`fileinfo.groups.${g}`)}</option>)}
            </Select>)}
          </Field>
        </div>
      )}
      {q.isLoading ? <Skeleton className="h-16 w-full" />
        : q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !files.length ? <EmptyLine text={t('files.empty')} />
        : !shown.length ? <EmptyLine text={t('fileinfo.noMatch')} action={<Button size="sm" variant="ghost" onClick={reset}>{t('fileinfo.reset')}</Button>} />
        : [...groups].map(([name, items]) => (
            <section key={name}>
              {name && <h3 className="mt-3 text-sm font-semibold text-muted">{name}</h3>}
              <ul className="divide-y divide-line">{items.map(row)}</ul>
            </section>
          ))}
      <p className="mt-3 text-xs text-muted">{t('files.note', { mb: MAX_MB })}</p>
      {adding && <UploadDialog base={base} visits={visits.data ?? []} onClose={() => setAdding(false)} onChanged={refresh} />}
      {editing && <DetailsDialog base={base} file={editing} visits={visits.data ?? []} onClose={() => setEditing(null)} onChanged={refresh} />}
      <Modal open={!!archiving} onOpenChange={(o) => { if (!o) setArchiving(null) }} title={t('files.archive')} description={archiving?.fileName}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); archive.mutate() }}>
          <Field label={t('files.archiveReason')}>{(a) => <Input {...a} required value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <div className="flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap"><Button type="button" variant="ghost" onClick={() => setArchiving(null)}>{t('common.cancel')}</Button><Button type="submit" loading={archive.isPending}>{t('files.archive')}</Button></div>
        </form>
      </Modal>
    </Card>
  )
}
