import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Archive, ArchiveRestore, ArrowLeft, CheckCircle2, FileSignatureIcon, Pencil, Plus } from '@/components/icons'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { LANGS } from '@/i18n'
import { get, post, put } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { fillPreview, unknownPlaceholders } from './preview'
import { KINDS, languageName, TEMPLATES_URL, templatesKey, type DocumentKind, type DocumentPlaceholder, type DocumentTemplate } from './types'
import { intlLocale } from '@/lib/format'

interface Draft { kind: DocumentKind; title: string; body: string; language: string }

/** Form texts by kind and language. A text becomes signable only after a clinician has read and approved it. */
export function TemplatesPage() {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast(); const qc = useQueryClient()
  const [language, setLanguage] = useState(i18n.language)
  const [showArchived, setShowArchived] = useState(false)
  /** undefined: the list; null: a new template; otherwise the opened one. */
  const [opened, setOpened] = useState<DocumentTemplate | null | undefined>(undefined)
  const [adding, setAdding] = useState(false)
  const [starterLanguage, setStarterLanguage] = useState(i18n.language)
  const q = useQuery({ queryKey: [...templatesKey, showArchived], queryFn: () => get<DocumentTemplate[]>(`${TEMPLATES_URL}?includeArchived=${showArchived}`) })
  const refresh = () => void qc.invalidateQueries({ queryKey: templatesKey })
  const archive = useMutation({
    mutationFn: (x: DocumentTemplate) => post<DocumentTemplate>(`${TEMPLATES_URL}/${x.id}/${x.isArchived ? 'restore' : 'archive'}`, {}),
    onSuccess: refresh,
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const starters = useMutation({
    mutationFn: () => post<DocumentTemplate[]>(`${TEMPLATES_URL}/starters`, { language: starterLanguage }),
    onSuccess: (added) => { refresh(); setAdding(false); toast.success(added.length ? t('documents.startersAdded') : t('documents.startersNothing')) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const manage = can(P.clinicManage)

  if (opened !== undefined) return <TemplateEditor key={opened?.id ?? 'new'} template={opened} onOpen={setOpened} onClose={() => setOpened(undefined)} />

  const shown = (q.data ?? []).filter((x) => !language || x.language === language)

  return (
    <div>
      <PageHeader title={t('documents.templatesTitle')} subtitle={t('documents.templatesSubtitle')}
        actions={manage ? <div className="flex flex-wrap gap-2">
          <Button variant="secondary" className="min-h-11" onClick={() => setAdding(true)}><FileSignatureIcon size={16} /> {t('documents.addStarters')}</Button>
          <Button className="min-h-11" onClick={() => setOpened(null)}><Plus size={16} /> {t('documents.newTemplate')}</Button>
        </div> : undefined} />
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div className="w-full sm:w-56">
          <Field label={t('documents.language')}>{(a) =>
            <Select {...a} className="min-h-11" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="">{t('documents.allLanguages')}</option>
              {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </Select>}
          </Field>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-5" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> {t('documents.showArchived')}
        </label>
      </div>
      {q.isLoading ? <Skeleton className="h-40 w-full" />
        : q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !shown.length ? <EmptyState title={t('documents.templatesEmpty')} hint={manage ? t('documents.templatesEmptyHint') : undefined}
            action={language && q.data?.length ? <Button size="sm" variant="secondary" className="min-h-11" onClick={() => setLanguage('')}>{t('documents.allLanguages')}</Button> : undefined} />
        : KINDS.filter((kind) => shown.some((x) => x.kind === kind)).map((kind) => (
            <Card key={kind} className="mb-4 p-5">
              <h2 className="mb-2 font-semibold">{t(`documents.kind.${kind}`)}</h2>
              <ul className="divide-y divide-line">
                {shown.filter((x) => x.kind === kind).map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <div className="min-w-0">
                      <span className="break-words font-medium">{x.title}</span>{' '}
                      <Badge tone={x.isApproved ? 'success' : 'warning'}>{x.isApproved ? t('documents.approved') : t('documents.notApproved')}</Badge>{' '}
                      {x.isArchived && <Badge tone="neutral">{t('documents.archived')}</Badge>}
                      <p className="text-xs text-muted">{languageName(x.language)} · {t('documents.version', { n: x.version })}{x.isStarter ? ` · ${t('documents.starter')}` : ''}</p>
                      {x.approvedAt && <p className="text-xs text-muted">{t('documents.approvedInfo', { name: x.approvedByName ?? '—', date: new Date(x.approvedAt).toLocaleDateString(intlLocale(i18n.language)) })}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" className="min-h-11" aria-label={`${t('documents.open')}: ${x.title}`} onClick={() => setOpened(x)}>
                        <Pencil size={16} /> {t('documents.open')}
                      </Button>
                      {manage && <Button size="sm" variant="ghost" className="min-h-11" disabled={archive.isPending} onClick={() => archive.mutate(x)}>
                        {x.isArchived ? <ArchiveRestore size={16} /> : <Archive size={16} />} {x.isArchived ? t('documents.restore') : t('documents.archive')}
                      </Button>}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
      <Modal open={adding} onOpenChange={setAdding} title={t('documents.addStarters')} description={t('documents.startersNote')}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); starters.mutate() }}>
          <Field label={t('documents.language')}>{(a) =>
            <Select {...a} className="min-h-11" value={starterLanguage} onChange={(e) => setStarterLanguage(e.target.value)}>
              {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </Select>}
          </Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setAdding(false)}>{t('common.cancel')}</Button>
            <Button type="submit" className="min-h-11" loading={starters.isPending}>{t('documents.addStarters')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

function TemplateEditor({ template, onOpen, onClose }: { template: DocumentTemplate | null; onOpen: (x: DocumentTemplate) => void; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast(); const qc = useQueryClient()
  const area = useRef<HTMLTextAreaElement>(null)
  const [draft, setDraft] = useState<Draft>(() => template
    ? { kind: template.kind, title: template.title, body: template.body, language: template.language }
    : { kind: 'Consent', title: '', body: '', language: i18n.language })
  const placeholders = useQuery({ queryKey: ['document-placeholders'], queryFn: () => get<DocumentPlaceholder[]>(`${TEMPLATES_URL}/placeholders`) })
  const editable = can(P.clinicManage) && !template?.isArchived
  const dirty = !template || draft.kind !== template.kind || draft.title !== template.title || draft.body !== template.body || draft.language !== template.language
  const saved = (x: DocumentTemplate, message: string) => {
    void qc.invalidateQueries({ queryKey: templatesKey }); toast.success(message); onOpen(x)
    setDraft({ kind: x.kind, title: x.title, body: x.body, language: x.language })
  }
  const save = useMutation({
    mutationFn: () => template ? put<DocumentTemplate>(`${TEMPLATES_URL}/${template.id}`, draft) : post<DocumentTemplate>(TEMPLATES_URL, draft),
    onSuccess: (x) => saved(x, t('documents.savedToast')),
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const approve = useMutation({
    mutationFn: () => post<DocumentTemplate>(`${TEMPLATES_URL}/${template!.id}/approve`, { version: template!.version }),
    onSuccess: (x) => saved(x, t('documents.approvedToast')),
    onError: (e) => { void qc.invalidateQueries({ queryKey: templatesKey }); toast.error(errorMessage(e, t)) },
  })
  const errors = fieldErrors(save.error)

  const insert = (key: string) => {
    const el = area.current
    const token = `{{${key}}}`
    const from = el?.selectionStart ?? draft.body.length
    const to = el?.selectionEnd ?? from
    setDraft({ ...draft, body: draft.body.slice(0, from) + token + draft.body.slice(to) })
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(from + token.length, from + token.length) })
  }

  // Obviously invented values, in the language of the text.
  const sample = (key: string) => t(`documents.sample.${key}`, { lng: draft.language })
  const values = Object.fromEntries((placeholders.data ?? []).map((p) => [p.key, sample(p.key)]))
  const unknown = placeholders.data ? unknownPlaceholders(draft.body, placeholders.data.map((p) => p.key)) : []

  return (
    <div>
      <Button variant="ghost" className="mb-2 min-h-11" onClick={onClose}><ArrowLeft size={16} /> {t('common.back')}</Button>
      <PageHeader title={template ? template.title : t('documents.newTemplate')}
        subtitle={template ? `${t('documents.version', { n: template.version })} · ${template.isApproved ? t('documents.approved') : t('documents.notApproved')}` : undefined} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="min-w-0 p-5">
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('documents.kindLabel')}>{(a) =>
                <Select {...a} className="min-h-11" disabled={!editable} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as DocumentKind })}>
                  {KINDS.map((k) => <option key={k} value={k}>{t(`documents.kind.${k}`)}</option>)}
                </Select>}
              </Field>
              <Field label={t('documents.language')}>{(a) =>
                <Select {...a} className="min-h-11" disabled={!editable} value={draft.language} onChange={(e) => setDraft({ ...draft, language: e.target.value })}>
                  {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                </Select>}
              </Field>
            </div>
            <Field label={t('documents.titleLabel')} error={errors.title}>{(a) =>
              <Input {...a} className="min-h-11" required maxLength={200} readOnly={!editable} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}
            </Field>
            <Field label={t('documents.body')} error={errors.body}>{(a) =>
              <Textarea {...a} ref={area} className="min-h-72 font-mono text-sm" required maxLength={20000} readOnly={!editable} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />}
            </Field>
            {editable && <div>
              <p className="mb-1 text-sm font-medium">{t('documents.insert')}</p>
              <div className="flex flex-wrap gap-2">
                {(placeholders.data ?? []).map((p) => (
                  <Button key={p.key} type="button" size="sm" variant="secondary" className="min-h-11" onClick={() => insert(p.key)}>
                    {t(`documents.placeholder.${p.key}`)}{p.needsClinical ? ' *' : ''}
                  </Button>
                ))}
              </div>
              <p className="mt-1 text-xs text-muted">{t('documents.clinicalHint')}</p>
            </div>}
            {editable && template?.isApproved && dirty && <p role="alert" className="text-sm text-warning">{t('documents.approvalLost')}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              {template && can(P.clinicalWrite) && !template.isApproved && !template.isArchived &&
                <Button type="button" variant="secondary" className="min-h-11" disabled={dirty} loading={approve.isPending} onClick={() => approve.mutate()}>
                  <CheckCircle2 size={16} /> {t('documents.approve')}
                </Button>}
              {editable && <Button type="submit" className="min-h-11" disabled={!dirty} loading={save.isPending}>{t('documents.save')}</Button>}
            </div>
          </form>
        </Card>
        <Card className="min-w-0 p-5">
          <h2 className="font-semibold">{t('documents.preview')}</h2>
          <p className="text-xs text-muted">{t('documents.previewNote')}</p>
          {unknown.length > 0 && <p role="alert" className="mt-2 break-words text-sm text-warning">{t('documents.unknown', { list: unknown.join(', ') })}</p>}
          <div lang={draft.language} className="mt-3 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{fillPreview(draft.body, values)}</div>
        </Card>
      </div>
    </div>
  )
}
