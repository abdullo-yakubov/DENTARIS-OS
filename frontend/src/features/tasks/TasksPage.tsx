import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, CheckCircle2, ClockIcon, Plus, Settings } from '@/components/icons'
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { formatDate } from '../inventory/forecast'
import { useClinic } from '../schedule/queries'
import { addDays, todayKey } from '../schedule/time'
import { isOpen, TASK_VIEWS, taskTitle, type Assignee, type Task, type TaskList, type TaskView } from './api'
import { CreateTaskDialog } from './CreateTaskDialog'
import { PriorityMark } from './PriorityMark'
import { RulesPanel } from './RulesPanel'
import { TaskDrawer } from './TaskDrawer'

export function TasksPage() {
  const { t } = useTranslation()
  const manage = useAuth().can(P.clinicManage)
  const [automation, setAutomation] = useState(false)
  const [creating, setCreating] = useState(false)
  return (
    <div>
      <PageHeader title={t('tasks.title')} subtitle={t('tasks.subtitle')} actions={(
        <div className="flex flex-wrap gap-2">
          {manage && (
            <Button variant="secondary" className="min-h-11" onClick={() => setAutomation((a) => !a)}>
              {automation ? <ArrowLeft className="size-4" /> : <Settings className="size-4" />}{t(automation ? 'tasks.back' : 'tasks.automation')}
            </Button>
          )}
          <Button className="min-h-11" onClick={() => setCreating(true)}><Plus className="size-4" />{t('tasks.create')}</Button>
        </div>
      )} />
      {automation && manage ? <RulesPanel /> : <Desk onCreate={() => setCreating(true)} />}
      <CreateTaskDialog open={creating} onOpenChange={setCreating} />
    </div>
  )
}

function Desk({ onCreate }: { onCreate: () => void }) {
  const { t, i18n } = useTranslation()
  const { timeZone } = useClinic()
  const toast = useToast()
  const qc = useQueryClient()
  const tomorrow = addDays(todayKey(timeZone), 1)
  const [view, setView] = useState<TaskView>('today')
  const [mine, setMine] = useState(false)
  const [kind, setKind] = useState('')
  const [assigneeId, setAssigneeId] = useState('')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [openId, setOpenId] = useState<string | null>(null)
  const [until, setUntil] = useState('')

  const params = new URLSearchParams({ view })
  if (mine) params.set('mine', 'true')
  if (kind) params.set('kind', kind)
  if (assigneeId) params.set('assigneeId', assigneeId)
  const query = params.toString()
  const q = useQuery({ queryKey: ['tasks', 'list', query], queryFn: () => get<TaskList>(`/api/tasks?${query}`), placeholderData: keepPreviousData, refetchInterval: 60_000 })
  const people = useQuery({ queryKey: ['tasks', 'assignees'], queryFn: () => get<Assignee[]>('/api/tasks/assignees') })
  const items = q.data?.items ?? []
  // Rows of the previous filter stay on screen while loading: they must not be acted on.
  const stale = q.isPlaceholderData
  const chosen = items.filter((x) => isOpen(x) && selected.has(x.id))

  const bulk = useMutation({
    mutationFn: (v: { action: 'done' | 'snooze'; until?: string; tasks: Task[] }) =>
      post('/api/tasks/bulk', { action: v.action, until: v.until ?? null, items: v.tasks.map((x) => ({ id: x.id, version: x.version })) }),
    onSuccess: () => { toast.success(t('common.saved')); setSelected(new Set()) },
    onError: (e) => toast.error(errorMessage(e, t)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })

  /** Changing what is listed drops the selection, so nothing unseen gets changed. */
  const filter = <T,>(set: (value: T) => void) => (value: T) => { set(value); setSelected(new Set()) }
  const toggle = (id: string) => setSelected((s) => {
    const next = new Set(s)
    if (!next.delete(id)) next.add(id)
    return next
  })

  // Physical keys, so the shortcuts work with a Russian or Tajik keyboard layout too.
  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-row]')
    const index = Number(row?.dataset.row)
    const task = items[index]
    if (!task) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      e.currentTarget.querySelector<HTMLElement>(`[data-row="${index + (e.key === 'ArrowDown' ? 1 : -1)}"] button`)?.focus()
    } else if (e.code === 'KeyN') {
      e.preventDefault()
      onCreate()
    } else if (!stale && isOpen(task)) {
      if (e.code === 'KeyX') { e.preventDefault(); toggle(task.id) }
      else if (!e.repeat && !bulk.isPending && (e.code === 'KeyD' || e.code === 'KeyS')) {
        e.preventDefault()
        const tasks = chosen.length ? chosen : [task]
        bulk.mutate(e.code === 'KeyD' ? { action: 'done', tasks } : { action: 'snooze', until: tomorrow, tasks })
      }
    }
  }

  const count = (v: TaskView) => (v === 'done' ? null : q.data?.counts[v] ?? null)

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={t('tasks.views.label')}>
        {TASK_VIEWS.map((v) => (
          <Button key={v} className="min-h-11" variant={view === v ? 'primary' : 'secondary'} aria-pressed={view === v} onClick={() => filter(setView)(v)}>
            {t(`tasks.views.${v}`)}{count(v) !== null && <span className="rounded-full bg-black/10 px-1.5 text-xs">{count(v)}</span>}
          </Button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={mine} onChange={(e) => filter(setMine)(e.target.checked)} />{t('tasks.mine')}</label>
        <Select className="w-auto" aria-label={t('tasks.kindLabel')} value={kind} onChange={(e) => filter(setKind)(e.target.value)}>
          <option value="">{t('tasks.allKinds')}</option>
          {[...new Set([...(q.data?.kinds ?? []), ...(kind ? [kind] : [])])].map((k) => <option key={k} value={k}>{t(`tasks.kind.${k}`)}</option>)}
        </Select>
        <Select className="w-auto" aria-label={t('tasks.assignee')} value={assigneeId} onChange={(e) => filter(setAssigneeId)(e.target.value)}>
          <option value="">{t('tasks.allAssignees')}</option>
          {people.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </div>

      {chosen.length > 0 && (
        <Card className="mb-3 flex flex-wrap items-center gap-2 p-3">
          <span className="mr-2 text-sm font-medium" role="status">{t('tasks.selected', { n: chosen.length })}</span>
          <Button size="sm" className="min-h-11" disabled={bulk.isPending || stale} onClick={() => bulk.mutate({ action: 'done', tasks: chosen })}><CheckCircle2 className="size-4" />{t('tasks.done')}</Button>
          <Input type="date" className="w-auto" aria-label={t('tasks.snoozeUntil')} min={tomorrow} value={until} onChange={(e) => setUntil(e.target.value)} />
          <Button size="sm" variant="secondary" className="min-h-11" disabled={bulk.isPending || stale} onClick={() => bulk.mutate({ action: 'snooze', until: until || tomorrow, tasks: chosen })}><ClockIcon className="size-4" />{t('tasks.snooze')}</Button>
          <Button size="sm" variant="ghost" className="min-h-11" onClick={() => setSelected(new Set())}>{t('tasks.clear')}</Button>
        </Card>
      )}

      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : !q.data ? <Skeleton className="h-60" /> :
        items.length === 0 ? <EmptyState title={t(`tasks.empty.${view}`)} /> : (
          <>
            <Card>
              <ul className={cn('divide-y divide-line', stale && 'opacity-60')} aria-busy={stale} onKeyDown={onKey}>
                {items.map((task, index) => (
                  <li key={task.id} data-row={index} className={cn('flex items-start gap-3 px-3', selected.has(task.id) && 'bg-brand/10')}>
                    <label className="grid min-h-11 w-6 shrink-0 place-items-center self-center">
                      {isOpen(task) && <input type="checkbox" checked={selected.has(task.id)} disabled={stale} onChange={() => toggle(task.id)} aria-label={t('tasks.select', { title: taskTitle(task, t, i18n.language) })} />}
                    </label>
                    <button type="button" className="min-w-0 flex-1 py-3 text-left" onClick={() => setOpenId(task.id)}>
                      <span className="block break-words font-medium">{taskTitle(task, t, i18n.language)}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                        <PriorityMark priority={task.priority} />
                        <Badge tone="blue">{t(`tasks.kind.${task.kind}`)}</Badge>
                        {task.patientName && <span>{task.patientName}</span>}
                        <span>{t('tasks.due')}: {formatDate(task.dueOn, i18n.language)}</span>
                        <span>{task.assigneeName ?? (task.assigneeRole ? t(`users.roles.${task.assigneeRole}`) : t('tasks.unassigned'))}</span>
                        {task.state !== 'Open' && <Badge tone={task.state === 'Done' ? 'success' : 'neutral'}>{t(`tasks.state.${task.state}`)}</Badge>}
                        {task.resolvedBySystem && <span>{t('tasks.events.AutoResolved')}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
            <p className="mt-2 text-xs text-muted">{t('tasks.shown', { n: items.length, total: q.data.total })} · {t('tasks.shortcuts')}</p>
          </>
        )}
      <TaskDrawer taskId={openId} onClose={() => setOpenId(null)} />
    </>
  )
}
