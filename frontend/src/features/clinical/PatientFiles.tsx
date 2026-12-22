import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Paperclip } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Skeleton } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { downloadFile, get, post, uploadFile } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { PatientFile } from '@/lib/types'

const MAX_MB = 25
const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/** Protected attachments (imaging, scans, documents). Type and size are validated on the server; this UI only pre-checks size. */
export function PatientFiles({ patientId }: { patientId: string }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast(); const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [archiving, setArchiving] = useState<PatientFile | null>(null)
  const [reason, setReason] = useState('')
  const key = ['files', patientId]
  const base = `/api/patients/${patientId}/files`
  const q = useQuery({ queryKey: key, queryFn: () => get<PatientFile[]>(base) })
  const upload = useMutation({
    mutationFn: (f: File) => uploadFile<PatientFile>(base, f),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: key }); toast.success(t('files.uploaded')) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const archive = useMutation({
    mutationFn: () => post(`${base}/${archiving!.id}/archive`, { reason }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: key }); setArchiving(null); setReason('') },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const pick = (f: File | undefined) => {
    if (!f) return
    if (f.size > MAX_MB * 1048576) { toast.error(t('files.tooLarge', { mb: MAX_MB })); return }
    upload.mutate(f)
  }

  return (
    <Card className="mt-4 p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t('files.title')}</h2>
        {can(P.clinicalWrite) && <>
          <input ref={input} type="file" className="sr-only" aria-label={t('files.choose')} accept="application/pdf,image/png,image/jpeg,image/webp,.dcm"
            onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
          <Button size="sm" loading={upload.isPending} onClick={() => input.current?.click()}><Paperclip size={16} /> {t('files.upload')}</Button>
        </>}
      </div>
      {q.isLoading ? <Skeleton className="h-16 w-full" />
        : q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data?.length ? <EmptyState title={t('files.empty')} />
        : <ul className="divide-y divide-line">
            {q.data.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0">
                  <span className="break-all font-medium">{f.fileName}</span>{' '}
                  <Badge tone="neutral">{f.contentType}</Badge>
                  <p className="text-xs text-muted">{kb(f.sizeBytes)} · {new Date(f.createdAt).toLocaleString(i18n.language)}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" aria-label={`${t('files.download')}: ${f.fileName}`}
                    onClick={() => void downloadFile(`${base}/${f.id}/content`, f.fileName).catch((e: unknown) => toast.error(errorMessage(e, t)))}><Download size={16} /> {t('files.download')}</Button>
                  {can(P.clinicalWrite) && <Button size="sm" variant="ghost" onClick={() => setArchiving(f)}>{t('files.archive')}</Button>}
                </div>
              </li>
            ))}
          </ul>}
      <p className="mt-3 text-xs text-muted">{t('files.note', { mb: MAX_MB })}</p>
      <Modal open={!!archiving} onOpenChange={(o) => { if (!o) setArchiving(null) }} title={t('files.archive')} description={archiving?.fileName}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); archive.mutate() }}>
          <Field label={t('files.archiveReason')}>{(a) => <Input {...a} required value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setArchiving(null)}>{t('common.cancel')}</Button><Button type="submit" loading={archive.isPending}>{t('files.archive')}</Button></div>
        </form>
      </Modal>
    </Card>
  )
}
