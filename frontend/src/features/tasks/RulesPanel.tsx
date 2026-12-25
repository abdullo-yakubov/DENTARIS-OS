import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight } from '@/components/icons'
import { Button, Card, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post, put } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { PRIORITIES, type Rule, type RunResult, type TaskPriority } from './api'

const ROLES = ['Owner', 'Administrator', 'Dentist', 'Receptionist', 'Manager']

/** Schematic view of the automation: condition -> action -> what closes the task. */
export function RulesPanel() {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [drafts, setDrafts] = useState<Record<string, Rule>>({})
  const q = useQuery({ queryKey: ['tasks', 'rules'], queryFn: () => get<Rule[]>('/api/tasks/rules') })
  const rules = (q.data ?? []).map((r) => drafts[r.kind] ?? r)
  const valid = (r: Rule) => r.threshold >= r.minThreshold && r.threshold <= r.maxThreshold && r.dueInDays >= 0 && r.dueInDays <= 60

  // A dry run uses the values on screen, saved or not, and writes nothing.
  const preview = useMutation({
    mutationFn: () => post<RunResult>('/api/tasks/rules/preview', { rules: rules.map((r) => ({ kind: r.kind, enabled: r.enabled, threshold: r.threshold })) }),
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const run = useMutation({
    mutationFn: () => post<RunResult>('/api/tasks/run', {}),
    onSuccess: (result) => {
      toast.success(t('tasks.rules.runResult', { created: sum(result, 'created'), resolved: sum(result, 'resolved') }))
      return qc.invalidateQueries({ queryKey: ['tasks'] })
    },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const save = useMutation({
    mutationFn: (r: Rule) => put<Rule>(`/api/tasks/rules/${r.kind}`, {
      enabled: r.enabled, threshold: r.threshold, priority: r.priority, dueInDays: r.dueInDays, assigneeRole: r.assigneeRole,
    }),
    onSuccess: async (_, r) => {
      toast.success(t('common.saved'))
      await qc.invalidateQueries({ queryKey: ['tasks', 'rules'] })
      setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([kind]) => kind !== r.kind)))
    },
    onError: (e) => toast.error(errorMessage(e, t)),
  })

  const edit = (rule: Rule, patch: Partial<Rule>) => { preview.reset(); setDrafts((d) => ({ ...d, [rule.kind]: { ...rule, ...patch } })) }

  if (q.isError) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
  if (!q.data) return <Skeleton className="h-60" />
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('tasks.rules.intro')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" className="min-h-11" loading={preview.isPending} disabled={!rules.every(valid)} onClick={() => preview.mutate()}>{t('tasks.rules.preview')}</Button>
        <Button className="min-h-11" loading={run.isPending} onClick={() => run.mutate()}>{t('tasks.rules.run')}</Button>
        <p role="status" className="text-sm font-medium">{preview.data ? t('tasks.rules.previewResult', { n: sum(preview.data, 'created') }) : ''}</p>
      </div>
      {rules.map((r) => {
        const row = preview.data?.rows.find((x) => x.kind === r.kind)
        return (
          <Card key={r.kind} className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex min-h-11 items-center gap-2 font-semibold">
                <input type="checkbox" checked={r.enabled} onChange={(e) => edit(r, { enabled: e.target.checked })} />
                {t(`tasks.kind.${r.kind}`)}
                <span className="sr-only">: {t('tasks.rules.enabled')}</span>
              </label>
              {row && <span className="text-sm text-muted">{row.created === null ? t('tasks.rules.hidden') : t('tasks.rules.willCreate', { n: row.created })}</span>}
            </div>
            <div className="my-2 grid items-stretch gap-2 text-sm md:grid-cols-[1fr_auto_1fr_auto_1fr]">
              <Step title={t('tasks.rules.when')} text={t(`tasks.rules.condition.${r.kind}`, { n: r.threshold })} />
              <ChevronRight className="hidden size-4 self-center text-muted md:block" aria-hidden />
              <Step title={t('tasks.rules.then')} text={t(`tasks.titles.${r.kind}`, PLACEHOLDERS)} />
              <ChevronRight className="hidden size-4 self-center text-muted md:block" aria-hidden />
              <Step title={t('tasks.rules.closes')} text={t(`tasks.rules.closing.${r.kind}`)} />
            </div>
            <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {r.maxThreshold > r.minThreshold && (
                <Field label={t('tasks.rules.threshold')}>{(a) => <Input {...a} type="number" min={r.minThreshold} max={r.maxThreshold} value={r.threshold} onChange={(e) => edit(r, { threshold: Number(e.target.value) })} />}</Field>
              )}
              <Field label={t('tasks.rules.priority')}>{(a) => (
                <Select {...a} value={r.priority} onChange={(e) => edit(r, { priority: e.target.value as TaskPriority })}>
                  {PRIORITIES.map((p) => <option key={p} value={p}>{t(`tasks.priority.${p}`)}</option>)}
                </Select>
              )}</Field>
              <Field label={t('tasks.rules.dueIn')}>{(a) => <Input {...a} type="number" min={0} max={60} value={r.dueInDays} onChange={(e) => edit(r, { dueInDays: Number(e.target.value) })} />}</Field>
              <Field label={t('tasks.rules.role')}>{(a) => (
                <Select {...a} value={r.assigneeRole ?? ''} onChange={(e) => edit(r, { assigneeRole: e.target.value || null })}>
                  <option value="">{t('tasks.rules.anyRole')}</option>
                  {ROLES.map((role) => <option key={role} value={role}>{t(`users.roles.${role}`)}</option>)}
                </Select>
              )}</Field>
              <Button variant="secondary" disabled={!drafts[r.kind] || !valid(r) || save.isPending} onClick={() => save.mutate(r)}>{t('tasks.rules.save')}</Button>
            </div>
          </Card>
        )
      })}
    </div>
  )
}

/** The scheme shows the sentence a task will carry, with blanks where the data goes. */
const PLACEHOLDERS: Record<string, string> = { lastVisit: '…', date: '…', since: '…', due: '…', expires: '…', time: '…', count: '…', amount: '…', currency: '', number: '…', lab: '…', name: '…', unit: '', onHand: '…', min: '…', batch: '…' }

const sum = (result: RunResult, key: 'created' | 'resolved') => result.rows.reduce((total, row) => total + (row[key] ?? 0), 0)

function Step({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface-2 p-2.5">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</div>
      <div>{text}</div>
    </div>
  )
}
