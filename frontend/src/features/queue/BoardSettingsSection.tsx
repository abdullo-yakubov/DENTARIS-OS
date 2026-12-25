import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyIcon } from '@/components/icons'
import { Modal } from '@/components/ui/dialog'
import { Button, Card, ErrorState, Field, Input, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { LANGS } from '@/i18n'
import { api, get, post, put } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { BoardSettings, BoardToken } from './types'

const KEY = ['queue', 'board']

/** Settings of the waiting-room screen. Render only for people with clinic.manage. */
export function BoardSettingsSection() {
  const { t } = useTranslation()
  const q = useQuery({ queryKey: KEY, queryFn: () => get<BoardSettings>('/api/queue/board') })
  return (
    <Card className="mt-8 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">{t('queue.settings.title')}</h2>
      <p className="mb-4 mt-1 text-sm text-muted">{t('queue.settings.hint')}</p>
      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data ? <Skeleton className="h-48" />
        : <><SettingsForm data={q.data} /><LinkBlock data={q.data} /></>}
    </Card>
  )
}

function SettingsForm({ data }: { data: BoardSettings }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [title, setTitle] = useState(data.title ?? '')
  const [languages, setLanguages] = useState(data.languages)
  const [showWait, setShowWait] = useState(data.showWait)
  const [soundDefault, setSoundDefault] = useState(data.soundDefault)
  const save = useMutation({
    mutationFn: () => put<BoardSettings>('/api/queue/board', { title: title.trim() || null, languages, showWait, soundDefault }),
    onSuccess: (s) => { qc.setQueryData(KEY, s); toast.success(t('queue.settings.saved')) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate() }
  // the order of ticking is the order of the announcements
  const toggle = (code: string) => setLanguages((old) => (old.includes(code) ? old.filter((c) => c !== code) : [...old, code]))

  return (
    <form className="grid gap-3" onSubmit={submit}>
      <Field label={t('queue.settings.screenTitle')}>
        {(a) => <Input {...a} className="h-11" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />}
      </Field>
      <fieldset>
        <legend className="text-sm font-medium">{t('queue.settings.languages')}</legend>
        <div className="flex flex-wrap gap-4">
          {LANGS.map((l) => (
            <label key={l.code} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={languages.includes(l.code)} onChange={() => toggle(l.code)} />
              {l.label}{languages.includes(l.code) && ` (${languages.indexOf(l.code) + 1})`}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={showWait} onChange={(e) => setShowWait(e.target.checked)} />
        {t('queue.settings.showWait')}
      </label>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={soundDefault} onChange={(e) => setSoundDefault(e.target.checked)} />
        {t('queue.settings.soundDefault')}
      </label>
      <div><Button type="submit" className="min-h-11" loading={save.isPending} disabled={languages.length === 0}>{t('queue.settings.save')}</Button></div>
    </form>
  )
}

function LinkBlock({ data }: { data: BoardSettings }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [link, setLink] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<'replace' | 'revoke' | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: KEY })
  const issue = useMutation({
    mutationFn: () => post<BoardToken>('/api/queue/board/token'),
    onSuccess: (r) => { setLink(`${location.origin}/board/${r.token}`); setConfirm(null); void refresh() },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const revoke = useMutation({
    mutationFn: () => api('DELETE', '/api/queue/board/token'),
    onSuccess: () => { setLink(null); setConfirm(null); void refresh(); toast.success(t('queue.settings.revoked')) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const copy = () => navigator.clipboard.writeText(link ?? '').then(
    () => toast.success(t('queue.settings.copied')),
    () => toast.error(t('queue.settings.copyFailed')),
  )

  return (
    <div className="mt-6 border-t border-line pt-4">
      <h3 className="font-semibold">{t('queue.settings.link')}</h3>
      <p className="mt-1 text-sm text-muted">
        {data.hasLink && data.issuedAt ? t('queue.settings.linkIssued', { date: new Date(data.issuedAt).toLocaleDateString(i18n.language) }) : t('queue.settings.noLink')}
      </p>
      {link && (
        <div className="mt-3 rounded-lg bg-surface-2 p-3">
          <p className="break-all text-sm">{link}</p>
          <p className="mt-1 text-xs text-warning">{t('queue.settings.once')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" variant="secondary" className="min-h-11" onClick={() => void copy()}><CopyIcon size={16} aria-hidden />{t('queue.settings.copy')}</Button>
            <Button asChild variant="ghost" className="min-h-11"><a href={link} target="_blank" rel="noreferrer">{t('queue.settings.open')}</a></Button>
          </div>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="secondary" className="min-h-11" loading={issue.isPending}
          onClick={() => (data.hasLink ? setConfirm('replace') : issue.mutate())}>
          {t(data.hasLink ? 'queue.settings.replace' : 'queue.settings.create')}
        </Button>
        {data.hasLink && <Button type="button" variant="danger" className="min-h-11" onClick={() => setConfirm('revoke')}>{t('queue.settings.revoke')}</Button>}
      </div>
      <Modal open={confirm !== null} onOpenChange={(open) => { if (!open) setConfirm(null) }}
        title={t(confirm === 'revoke' ? 'queue.settings.revoke' : 'queue.settings.replace')} description={t('queue.settings.confirm')}>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => setConfirm(null)}>{t('common.cancel')}</Button>
          <Button type="button" variant="danger" className="min-h-11" loading={issue.isPending || revoke.isPending}
            onClick={() => (confirm === 'revoke' ? revoke.mutate() : issue.mutate())}>
            {t(confirm === 'revoke' ? 'queue.settings.revoke' : 'queue.settings.replace')}
          </Button>
        </div>
      </Modal>
    </div>
  )
}
