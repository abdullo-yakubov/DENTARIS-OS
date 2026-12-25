import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SparkIcon } from '@/components/icons'
import { Badge, Button, Field, Select } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { failureOf, requestDraft, type AiFailure, type AiStatus, type AiTask } from './aiApi'
import { diffWords, type Segment } from './diff'

const TASKS: AiTask[] = ['structure', 'rephrase', 'summarize']
const TIMEOUT_MS = 120_000

interface Props {
  /** Current text of the draft field. */
  text: string
  /** Called only when the person clicks insert. The caller puts the text into its unsaved form state. */
  onInsert: (draft: string) => void
}

/** Text assistant for an unfinished draft. Nothing is saved or applied by itself. */
export function AssistantPanel(props: Props) {
  const { can } = useAuth()
  const allowed = can(P.aiUse)
  const status = useQuery({ queryKey: ['ai-status'], queryFn: () => get<AiStatus>('/api/ai/status'), enabled: allowed, staleTime: 60_000 })
  if (!allowed || !status.data?.enabled || status.data.provider !== 'ollama') return null
  return <Panel {...props} model={status.data.model ?? ''} />
}

function Panel({ text, onInsert, model }: Props & { model: string }) {
  const { t } = useTranslation()
  const [task, setTask] = useState<AiTask>('structure')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<{ source: string; draft: string } | null>(null)
  const [failure, setFailure] = useState<AiFailure | null>(null)
  const [inserted, setInserted] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  const run = async () => {
    const controller = new AbortController()
    request.current = controller
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; controller.abort() }, TIMEOUT_MS)
    setRunning(true)
    setResult(null)
    setFailure(null)
    setInserted(false)
    try {
      const source = text
      const answer = await requestDraft(task, source, controller.signal)
      setResult({ source, draft: answer.draft })
    } catch (error) {
      setFailure(failureOf(error, timedOut))
    } finally {
      clearTimeout(timer)
      setRunning(false)
    }
  }

  const diff = result ? diffWords(result.source, result.draft) : null

  return (
    <section aria-label={t('assistant.title')} className="grid gap-3 rounded-lg border border-line bg-surface-2/50 p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><SparkIcon size={16} aria-hidden /> {t('assistant.title')}</h3>
      <p className="text-xs text-muted">{t('assistant.privacy', { model })}</p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 grow">
          <Field label={t('assistant.task')}>
            {(a) => <Select {...a} value={task} disabled={running} onChange={(e) => setTask(e.target.value as AiTask)}>{TASKS.map((x) => <option key={x} value={x}>{t(`assistant.tasks.${x}`)}</option>)}</Select>}
          </Field>
        </div>
        {running
          ? <Button type="button" variant="secondary" className="h-11" onClick={() => request.current?.abort()}>{t('assistant.cancel')}</Button>
          : <Button type="button" variant="secondary" className="h-11" disabled={!text.trim()} onClick={() => void run()}>{t('assistant.run')}</Button>}
      </div>
      <p role="status" className="text-sm text-muted">{running ? t('assistant.working') : inserted ? t('assistant.inserted') : ''}</p>
      {failure && <p role="alert" className="text-sm text-danger">{t(`assistant.errors.${failure}`)}</p>}
      {result && diff && (
        <div className="grid gap-2">
          <Badge tone="warning">{t('assistant.draftLabel')}</Badge>
          <div className="grid gap-2 sm:grid-cols-2">
            <Side title={t('assistant.original')} segments={diff.original} mark="bg-danger/20 line-through" />
            <Side title={t('assistant.draft')} segments={diff.draft} mark="bg-success/20" />
          </div>
          {text !== result.source && <p className="text-xs text-warning">{t('assistant.stale')}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" className="h-11" onClick={() => setResult(null)}>{t('assistant.discard')}</Button>
            <Button type="button" className="h-11" onClick={() => { onInsert(result.draft); setResult(null); setInserted(true) }}>{t('assistant.insert')}</Button>
          </div>
        </div>
      )}
    </section>
  )
}

function Side({ title, segments, mark }: { title: string; segments: Segment[]; mark: string }) {
  return (
    <div>
      <h4 className="mb-1 text-xs font-medium text-muted">{title}</h4>
      <p tabIndex={0} className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md border border-line bg-surface p-2 text-sm">
        {segments.map((s, i) => (s.changed ? <mark key={i} className={`text-fg ${mark}`}>{s.text}</mark> : <span key={i}>{s.text}</span>))}
      </p>
    </div>
  )
}
