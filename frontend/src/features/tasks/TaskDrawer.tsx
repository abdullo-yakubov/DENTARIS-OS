import * as D from '@radix-ui/react-dialog'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Banknote, Boxes, CalendarDays, CalendarPlus, CheckCircle2, ClockIcon, Phone, User, Wrench, X } from '@/components/icons'
import { Badge, Button, ErrorState, Field, Input, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '../inventory/forecast'
import { useClinic } from '../schedule/queries'
import { addDays, formatDateTime, todayKey } from '../schedule/time'
import { isOpen, taskTitle, type Assignee, type Task, type TaskDetail } from './api'
import { PriorityMark } from './PriorityMark'

export function TaskDrawer({ taskId, onClose }: { taskId: string | null; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <D.Root open={!!taskId} onOpenChange={(open) => { if (!open) onClose() }}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-navy-950/60" />
        <D.Content aria-describedby={undefined} className="animate-fade-in fixed inset-y-0 right-0 z-50 w-full max-w-md overflow-y-auto border-l border-line bg-surface p-5 shadow-card focus:outline-none">
          <D.Close aria-label={t('common.close')} className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-lg text-muted hover:bg-surface-2"><X size={18} /></D.Close>
          {taskId && <DrawerBody key={taskId} taskId={taskId} />}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

function DrawerBody({ taskId }: { taskId: string }) {
  const { t } = useTranslation()
  const q = useQuery({ queryKey: ['tasks', 'detail', taskId], queryFn: () => get<TaskDetail>(`/api/tasks/${taskId}`) })
  if (q.isError) return <><D.Title className="sr-only">{t('tasks.title')}</D.Title><ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /></>
  if (!q.data) return <><D.Title className="sr-only">{t('tasks.title')}</D.Title><Skeleton className="mt-12 h-60" /></>
  return <Detail detail={q.data} />
}

function Detail({ detail: { task, history } }: { detail: TaskDetail }) {
  const { t, i18n } = useTranslation()
  const { timeZone } = useClinic()
  const toast = useToast()
  const qc = useQueryClient()
  const tomorrow = addDays(todayKey(timeZone), 1)
  const [until, setUntil] = useState('')
  const [comment, setComment] = useState('')
  const people = useQuery({ queryKey: ['tasks', 'assignees'], queryFn: () => get<Assignee[]>('/api/tasks/assignees') })
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => post(`/api/tasks/${task.id}/${path}`, body),
    onSuccess: (_, v) => { toast.success(t('common.saved')); if (v.path === 'comments') setComment('') },
    onError: (e) => toast.error(errorMessage(e, t)),
    // Refreshed after failures too: a stale version must be replaced.
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
  const run = (path: string, body: object = {}) => act.mutate({ path, body: { version: task.version, ...body } })
  const open = isOpen(task)

  return (
    <div className="space-y-5">
      <header className="pr-12">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <Badge tone="blue">{t(`tasks.kind.${task.kind}`)}</Badge>
          <Badge tone={task.state === 'Done' ? 'success' : task.state === 'InProgress' ? 'brand' : 'neutral'}>{t(`tasks.state.${task.state}`)}</Badge>
          <PriorityMark priority={task.priority} />
        </div>
        <D.Title className="break-words text-lg font-semibold">{taskTitle(task, t, i18n.language)}</D.Title>
        <p className="mt-1 text-sm text-muted">{t('tasks.due')}: {formatDate(task.dueOn, i18n.language)}{task.patientName ? ` · ${task.patientName}` : ''}</p>
        {task.resolvedBySystem && <p className="mt-1 text-sm text-success">{t('tasks.resolvedBySystem')}</p>}
        {task.note && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{task.note}</p>}
      </header>

      <NextActions task={task} />

      {open && (
        <div className="space-y-3 border-t border-line pt-4">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => run('done')} disabled={act.isPending}><CheckCircle2 className="size-4" />{t('tasks.done')}</Button>
            {task.state === 'Open' && <Button variant="secondary" onClick={() => run('start')} disabled={act.isPending}>{t('tasks.start')}</Button>}
            <Button variant="ghost" onClick={() => run('cancel')} disabled={act.isPending}>{t('tasks.cancel')}</Button>
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1"><Field label={t('tasks.snoozeUntil')}>{(a) => <Input {...a} type="date" min={tomorrow} value={until} onChange={(e) => setUntil(e.target.value)} />}</Field></div>
            <Button variant="secondary" disabled={!until || act.isPending} onClick={() => run('snooze', { until })}><ClockIcon className="size-4" />{t('tasks.snooze')}</Button>
          </div>
          <Field label={t('tasks.assignee')}>{(a) => (
            <Select {...a} value={task.assigneeId ?? ''} disabled={act.isPending} onChange={(e) => run('assign', { assigneeId: e.target.value || null })}>
              <option value="">{t('tasks.unassigned')}</option>
              {people.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          )}</Field>
        </div>
      )}
      {!open && <Button variant="secondary" onClick={() => run('reopen')} disabled={act.isPending}>{t('tasks.reopen')}</Button>}

      <form className="space-y-2 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); act.mutate({ path: 'comments', body: { text: comment.trim() } }) }}>
        <Field label={t('tasks.comment')}>{(a) => <Textarea {...a} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />}</Field>
        <Button type="submit" size="sm" variant="secondary" disabled={!comment.trim() || act.isPending}>{t('tasks.addComment')}</Button>
      </form>

      <section className="border-t border-line pt-4">
        <h3 className="mb-2 text-sm font-semibold">{t('tasks.history')}</h3>
        <ol className="space-y-2 text-sm">
          {history.map((h) => (
            <li key={h.id}>
              <div className="font-medium">{t(`tasks.events.${h.type}`)}{h.text ? <span className="whitespace-pre-wrap break-words font-normal">: {h.type === 'Snoozed' ? formatDate(h.text, i18n.language) : h.text}</span> : null}</div>
              <div className="text-xs text-muted">{h.actorId ? h.actorName ?? '—' : t('tasks.system')} · {formatDateTime(h.at, timeZone, i18n.language)}</div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}

/** Context links. Only destinations the person may open are offered. */
function NextActions({ task }: { task: Task }) {
  const { t } = useTranslation()
  const { can } = useAuth()
  const patient = task.patientId
  const links: { to: string; label: string; icon: typeof User }[] = []
  if (patient && can(P.appointmentsWrite)) links.push({ to: `/schedule?new=1&patient=${patient}`, label: t('tasks.actions.book'), icon: CalendarPlus })
  if (patient && can(P.patientsRead)) links.push({ to: `/patients/${patient}`, label: t('tasks.actions.card'), icon: User })
  if (patient && task.kind === 'Debt' && can(P.financeRead)) links.push({ to: `/patients/${patient}?tab=finance`, label: t('tasks.actions.invoice'), icon: Banknote })
  if (task.kind === 'UnconfirmedVisit' && can(P.appointmentsRead)) links.push({ to: '/schedule', label: t('tasks.actions.schedule'), icon: CalendarDays })
  if ((task.kind === 'LowStock' || task.kind === 'ExpiringStock') && can(P.inventoryRead)) links.push({ to: '/inventory', label: t('tasks.actions.inventory'), icon: Boxes })
  if ((task.kind === 'LabOverdue' || task.kind === 'EquipmentService') && can(P.inventoryRead)) links.push({ to: '/operations', label: t('tasks.actions.operations'), icon: Wrench })
  if (!links.length && !task.patientPhone) return null
  return (
    <nav aria-label={t('tasks.actions.label')} className="flex flex-wrap gap-2">
      {task.patientPhone && <Button asChild variant="secondary" size="sm" className="min-h-11"><a href={`tel:${task.patientPhone}`}><Phone className="size-4" />{t('tasks.actions.call')} {task.patientPhone}</a></Button>}
      {links.map(({ to, label, icon: Icon }) => (
        <Button key={to} asChild variant="secondary" size="sm" className="min-h-11"><Link to={to}><Icon className="size-4" />{label}</Link></Button>
      ))}
    </nav>
  )
}
