import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Paperclip, X } from '@/components/icons'
import { Button, Field, Input, Select, Textarea } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { put } from '@/lib/api'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { intlLocale } from '@/lib/format'
import { formatSize } from '@/features/patients/format'
import { ACCEPT, CATEGORIES, emptyDetails, hasDetails, isFdi, MAX_MB, toRequest, uploadWithProgress, type FileCategory, type FileDetails, type FileRecord, type Visit } from './patientFileModel'

const THUMB_WIDTH = 112

async function makeThumbnail(url: string): Promise<string> {
  const r = await fetch(url, { credentials: 'same-origin' })
  if (!r.ok) throw new Error('thumbnail')
  const bitmap = await createImageBitmap(await r.blob(), { resizeWidth: THUMB_WIDTH })
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.8)
}

/** Made in the browser from the authorised download, only once the row scrolls into view. Decorative: the name is beside it. */
export function Thumbnail({ fileId, url }: { fileId: string; url: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setVisible(true); observer.disconnect() } })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const thumb = useQuery({ queryKey: ['file-thumb', fileId], queryFn: () => makeThumbnail(url), enabled: visible, staleTime: Infinity, retry: false })
  return (
    <span ref={box} aria-hidden className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-md bg-surface-2 text-muted">
      {thumb.data ? <img src={thumb.data} alt="" className="h-full w-full object-cover" /> : <Paperclip size={18} />}
    </span>
  )
}

function DetailFields({ value, onChange, visits, errors }: { value: FileDetails; onChange: (d: FileDetails) => void; visits: Visit[]; errors: Record<string, string> }) {
  const { t, i18n } = useTranslation()
  const set = (patch: Partial<FileDetails>) => onChange({ ...value, ...patch })
  const toothError = value.tooth && !isFdi(value.tooth) ? t('fileinfo.toothInvalid') : errors.toothFdi
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t('fileinfo.category')} error={errors.category}>{(a) => (
        <Select {...a} value={value.category} onChange={(e) => set({ category: e.target.value as FileCategory })}>
          {CATEGORIES.map((c) => <option key={c} value={c}>{t(`fileinfo.categories.${c}`)}</option>)}
        </Select>)}
      </Field>
      <Field label={t('fileinfo.visit')} error={errors.appointmentId}>{(a) => (
        <Select {...a} value={value.appointmentId} onChange={(e) => set({ appointmentId: e.target.value })}>
          <option value="">{t('fileinfo.noVisit')}</option>
          {visits.map((v) => <option key={v.id} value={v.id}>{new Date(v.startsAt).toLocaleString(intlLocale(i18n.language))}</option>)}
        </Select>)}
      </Field>
      <Field label={t('fileinfo.tooth')} error={toothError}>{(a) => <Input {...a} inputMode="numeric" maxLength={2} value={value.tooth} onChange={(e) => set({ tooth: e.target.value.trim() })} />}</Field>
      <Field label={t('fileinfo.takenOn')} error={errors.takenOn}>{(a) => <Input {...a} type="date" value={value.takenOn} onChange={(e) => set({ takenOn: e.target.value })} />}</Field>
      <div className="sm:col-span-2">
        <Field label={t('fileinfo.description')} error={errors.description}>{(a) => <Textarea {...a} maxLength={500} value={value.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
      </div>
    </div>
  )
}

/** Mounted only while open, so every opening starts from a clean form. */
export function UploadDialog({ base, visits, onClose, onChanged }: { base: string; visits: Visit[]; onClose: () => void; onChanged: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [details, setDetails] = useState<FileDetails>(emptyDetails)
  const [progress, setProgress] = useState<{ name: string; fraction: number } | null>(null)
  const [failures, setFailures] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)

  const add = (list: FileList | null) => {
    const picked = Array.from(list ?? [])
    for (const f of picked) if (f.size > MAX_MB * 1048576) toast.error(t('files.tooLarge', { mb: MAX_MB }))
    setFiles((current) => [...current, ...picked.filter((f) => f.size <= MAX_MB * 1048576)])
  }

  const send = useMutation({
    mutationFn: async () => {
      const failed: string[] = []
      for (const file of files) {
        let uploaded = false
        try {
          setProgress({ name: file.name, fraction: 0 })
          const saved = await uploadWithProgress(base, file, (fraction) => setProgress({ name: file.name, fraction }))
          uploaded = true
          if (hasDetails(details)) await put(`${base}/${saved.id}`, toRequest(details))
        } catch (e) {
          failed.push(t(uploaded ? 'fileinfo.detailsFailed' : 'fileinfo.failed', { name: file.name, message: errorMessage(e, t) }))
        }
      }
      return failed
    },
    onSuccess: (failed) => {
      onChanged()
      setProgress(null)
      if (failed.length === 0) { toast.success(t('files.uploaded')); onClose(); return }
      setFailures(failed)
      setFiles([])
    },
  })

  const invalidTooth = !!details.tooth && !isFdi(details.tooth)
  return (
    <Modal open onOpenChange={(o) => { if (!o && !send.isPending) onClose() }} title={t('fileinfo.addTitle')}>
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); setFailures([]); send.mutate() }}>
        <div
          className={`rounded-lg border border-dashed p-5 text-center text-sm ${dragging ? 'border-accent bg-accent/10' : 'border-line'}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); if (!send.isPending) add(e.dataTransfer.files) }}>
          <span className="text-muted">{t('fileinfo.drop')}</span>{' '}
          <button type="button" className="font-medium text-accent underline" onClick={() => input.current?.click()}>{t('fileinfo.browse')}</button>
          <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-label={t('fileinfo.dropInput')} accept={ACCEPT}
            onChange={(e) => { add(e.target.files); e.target.value = '' }} />
          <p className="mt-2 text-xs text-muted">{t('files.note', { mb: MAX_MB })}</p>
        </div>
        {files.length > 0 && (
          <ul className="divide-y divide-line text-sm">
            {files.map((f, index) => (
              <li key={`${f.name}-${index}`} className="flex items-center justify-between gap-2 py-1">
                <span className="min-w-0 break-all">{f.name} <span className="text-xs text-muted">{formatSize(f.size, i18n.language)}</span></span>
                <Button type="button" size="sm" variant="ghost" disabled={send.isPending} aria-label={t('fileinfo.remove', { name: f.name })}
                  onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}><X size={16} /></Button>
              </li>
            ))}
          </ul>
        )}
        <DetailFields value={details} onChange={setDetails} visits={visits} errors={{}} />
        {progress && (
          <div className="text-xs text-muted">
            <p className="break-all">{t('fileinfo.progress', { name: progress.name })}</p>
            <progress className="h-2 w-full" max={1} value={progress.fraction} aria-label={t('fileinfo.progress', { name: progress.name })} />
          </div>
        )}
        {failures.length > 0 && <ul role="alert" className="text-sm text-danger">{failures.map((m) => <li key={m}>{m}</li>)}</ul>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={send.isPending} onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={send.isPending} disabled={files.length === 0 || invalidTooth}>{t('fileinfo.send', { count: files.length })}</Button>
        </div>
      </form>
    </Modal>
  )
}

export function DetailsDialog({ base, file, visits, onClose, onChanged }: { base: string; file: FileRecord; visits: Visit[]; onClose: () => void; onChanged: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [details, setDetails] = useState<FileDetails>({
    category: file.category, appointmentId: file.appointmentId ?? '', tooth: file.toothFdi?.toString() ?? '', takenOn: file.takenOn ?? '', description: file.description ?? '',
  })
  const save = useMutation({
    mutationFn: () => put(`${base}/${file.id}`, toRequest(details)),
    onSuccess: () => { onChanged(); toast.success(t('fileinfo.saved')); onClose() },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('fileinfo.editTitle')} description={file.fileName}>
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
        <DetailFields value={details} onChange={setDetails} visits={visits} errors={fieldErrors(save.error)} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={save.isPending} disabled={!!details.tooth && !isFdi(details.tooth)}>{t('fileinfo.save')}</Button>
        </div>
      </form>
    </Modal>
  )
}
