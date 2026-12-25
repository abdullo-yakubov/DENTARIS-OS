import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, ErrorState, Field, Input, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { LANGS } from '@/i18n'
import { get, put } from '@/lib/api'
import { useAuth, P } from '@/lib/auth'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { KINDS, PLACEHOLDERS, type Kind, type MessagingSettings, type Template } from './types'

const TEMPLATES = ['messages', 'templates']
const SETTINGS = ['messages', 'settings']

/** Templates and quiet hours. Everyone who sees messages may read them; only clinic.manage changes them. */
export function SettingsPanel() {
  const { t } = useTranslation()
  const { can } = useAuth()
  const [kind, setKind] = useState<Kind>('Reminder')
  const [language, setLanguage] = useState<string>('ru')
  const templates = useQuery({ queryKey: TEMPLATES, queryFn: () => get<Template[]>('/api/messages/templates') })
  const settings = useQuery({ queryKey: SETTINGS, queryFn: () => get<MessagingSettings>('/api/messages/settings') })
  const current = templates.data?.find((x) => x.kind === kind && x.language === language)
  const canManage = can(P.clinicManage)

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-4 sm:p-6">
        <h2 className="mb-3 text-lg font-semibold">{t('messages.templates.title')}</h2>
        <div className="mb-3 grid gap-3 sm:grid-cols-2">
          <Field label={t('messages.kindLabel')}>
            {(a) => <Select {...a} className="h-11" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{KINDS.map((k) => <option key={k} value={k}>{t(`messages.kind.${k}`)}</option>)}</Select>}
          </Field>
          <Field label={t('messages.languageLabel')}>
            {(a) => <Select {...a} className="h-11" value={language} onChange={(e) => setLanguage(e.target.value)}>{LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</Select>}
          </Field>
        </div>
        {templates.isError ? <ErrorState message={errorMessage(templates.error, t)} onRetry={() => void templates.refetch()} />
          : !current ? <Skeleton className="h-40" />
          : <TemplateForm key={`${kind}|${language}|${current.body}`} template={current} readOnly={!canManage} />}
      </Card>
      <Card className="p-4 sm:p-6">
        <h2 className="mb-3 text-lg font-semibold">{t('messages.quiet.title')}</h2>
        {settings.isError ? <ErrorState message={errorMessage(settings.error, t)} onRetry={() => void settings.refetch()} />
          : !settings.data ? <Skeleton className="h-32" />
          : <QuietForm data={settings.data} readOnly={!canManage} />}
      </Card>
    </div>
  )
}

function TemplateForm({ template, readOnly }: { template: Template; readOnly: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [body, setBody] = useState(template.body)
  const save = useMutation({
    mutationFn: (value: string | null) => put<Template>(`/api/messages/templates/${template.kind}/${template.language}`, { body: value }),
    onSuccess: async () => { toast.success(t('messages.templates.saved')); await qc.invalidateQueries({ queryKey: TEMPLATES }) },
    onError: (e) => toast.error(Object.values(fieldErrors(e))[0] ? t('messages.templates.invalid') : errorMessage(e, t)),
  })
  // sample values only: the preview never uses a real person
  const preview = PLACEHOLDERS.reduce((text, name) => text.replaceAll(`{${name}}`, t(`messages.sample.${name}`, { lng: template.language })), body)
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(body) }
  return (
    <form className="grid gap-3" onSubmit={submit}>
      <Field label={t('messages.templates.body')} hint={`${t('messages.templates.placeholders')} ${PLACEHOLDERS.map((p) => `{${p}}`).join(' ')}`}>
        {(a) => <Textarea {...a} rows={5} maxLength={600} readOnly={readOnly} value={body} onChange={(e) => setBody(e.target.value)} />}
      </Field>
      <p className="text-xs text-muted">{t('messages.templates.noClinical')}</p>
      <div className="rounded-lg bg-surface-2 p-3 text-sm">
        <p className="mb-1 text-xs text-muted">{t('messages.templates.preview')}</p>
        <p className="whitespace-pre-wrap break-words" lang={template.language}>{preview}</p>
      </div>
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="min-h-11" loading={save.isPending} disabled={!body.trim()}>{t('messages.templates.save')}</Button>
          {!template.isDefault && (
            <Button type="button" variant="secondary" className="min-h-11" disabled={save.isPending} onClick={() => save.mutate(null)}>{t('messages.templates.restore')}</Button>
          )}
        </div>
      )}
    </form>
  )
}

function QuietForm({ data, readOnly }: { data: MessagingSettings; readOnly: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [start, setStart] = useState(data.quietStart.slice(0, 5))
  const [end, setEnd] = useState(data.quietEnd.slice(0, 5))
  const save = useMutation({
    mutationFn: () => put<MessagingSettings>('/api/messages/settings', { quietStart: `${start}:00`, quietEnd: `${end}:00` }),
    onSuccess: (s) => { qc.setQueryData(SETTINGS, s); toast.success(t('messages.quiet.saved')) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate() }
  return (
    <form className="grid gap-3" onSubmit={submit}>
      <p className="text-sm text-muted">{t('messages.quiet.hint')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('messages.quiet.from')}>
          {(a) => <Input {...a} className="h-11" type="time" required readOnly={readOnly} value={start} onChange={(e) => setStart(e.target.value)} />}
        </Field>
        <Field label={t('messages.quiet.to')}>
          {(a) => <Input {...a} className="h-11" type="time" required readOnly={readOnly} value={end} onChange={(e) => setEnd(e.target.value)} />}
        </Field>
      </div>
      {!readOnly && <div><Button type="submit" className="min-h-11" loading={save.isPending}>{t('messages.quiet.save')}</Button></div>}
    </form>
  )
}
