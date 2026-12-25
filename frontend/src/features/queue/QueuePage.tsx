import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertTriangle, ChairIcon, ClockIcon } from '@/components/icons'
import { Badge, Button, EmptyState, ErrorState, Field, PageHeader, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { useAuth, P } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { intlLocale } from '@/lib/format'
import { cn } from '@/lib/utils'
import { invalidateSchedule, useClinic, useNow } from '../schedule/queries'
import { formatTime } from '../schedule/time'
import { waitLevel } from '../schedule/waiting'
import type { Queue, QueuePlace, QueueTicket, TicketState } from './types'

type Action = 'call' | 'skip' | 'return' | 'start' | 'finish'

const CHAIR_KEY = 'dentalis.queue.chair'
const COLUMNS: { id: TicketState; states: TicketState[] }[] = [
  { id: 'Waiting', states: ['Waiting', 'Skipped'] },
  { id: 'Called', states: ['Called'] },
  { id: 'InService', states: ['InService'] },
  { id: 'Done', states: ['Done'] },
]
const ACTIONS: Record<TicketState, Action[]> = {
  Waiting: ['call', 'start', 'skip'],
  Called: ['start', 'call', 'return', 'skip', 'finish'],
  InService: ['finish'],
  Skipped: ['return'],
  Done: [],
}

export function QueuePage() {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const { can } = useAuth()
  const canWrite = can(P.appointmentsWrite)
  const [chairId, setChairId] = useState(() => localStorage.getItem(CHAIR_KEY) ?? '')

  // `sync` also issues tickets to everyone who has arrived; read-only users only look
  const q = useQuery({
    queryKey: ['queue', 'today', canWrite],
    queryFn: () => (canWrite ? post<Queue>('/api/queue/sync') : get<Queue>('/api/queue')),
    refetchInterval: 10_000,
  })
  const places = useQuery({ queryKey: ['queue', 'places'], queryFn: () => get<QueuePlace[]>('/api/queue/places') })
  const chair = places.data?.some((p) => p.chairId === chairId) ? chairId : ''

  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: Action }) =>
      post(`/api/queue/tickets/${id}/${action}`, action === 'call' ? { chairId: chair || null } : undefined),
    onError: (e) => toast.error(errorMessage(e, t)),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['queue'] }), invalidateSchedule(qc)]),
  })

  const pickChair = (value: string) => {
    localStorage.setItem(CHAIR_KEY, value)
    setChairId(value)
  }

  return (
    <>
      <PageHeader title={t('queue.title')} subtitle={t('queue.subtitle')} actions={canWrite && places.data && places.data.length > 0 ? (
        <Field label={t('queue.callTo')}>
          {(a) => (
            <Select {...a} className="h-11 min-w-48" value={chair} onChange={(e) => pickChair(e.target.value)}>
              <option value="">{t('queue.chairFromVisit')}</option>
              {places.data.map((p) => <option key={p.chairId} value={p.chairId}>{p.label}</option>)}
            </Select>
          )}
        </Field>
      ) : undefined} />

      {q.isError && q.data && <p role="status" className="mb-3 text-sm text-warning">{t('queue.stale')}</p>}
      {q.isError && !q.data ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data ? <Skeleton className="h-64" />
        : q.data.tickets.length === 0 ? <EmptyState title={t('queue.empty')} hint={t('queue.emptyHint')} />
        : <Columns queue={q.data} receivedAt={q.dataUpdatedAt} canWrite={canWrite} busy={act.isPending}
            onAction={(id, action) => act.mutate({ id, action })} />}
    </>
  )
}

function Columns({ queue, receivedAt, canWrite, busy, onAction }: {
  queue: Queue; receivedAt: number; canWrite: boolean; busy: boolean; onAction: (id: string, action: Action) => void
}) {
  const { t } = useTranslation()
  const { timeZone } = useClinic()
  // timers run on the server's clock, whatever this device thinks the time is
  const now = useNow() + (Date.parse(queue.serverTime) - receivedAt)
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {COLUMNS.map((column) => {
        const tickets = queue.tickets.filter((x) => column.states.includes(x.state))
          // those skipped go to the end; the rest keep the order in which they are expected to be seen
          .sort((a, b) => Number(a.state === 'Skipped') - Number(b.state === 'Skipped')
            || (a.estimatedStart ?? a.arrivedAt).localeCompare(b.estimatedStart ?? b.arrivedAt))
        return (
          <section key={column.id} aria-label={t(`queue.columns.${column.id}`)} className="min-w-0">
            <h2 className="mb-2 flex items-center justify-between gap-2 font-semibold">
              {t(`queue.columns.${column.id}`)}<Badge>{tickets.length}</Badge>
            </h2>
            {tickets.length === 0 ? <p className="rounded-card border border-dashed border-line p-4 text-sm text-muted">{t('queue.columnEmpty')}</p> : (
              <ul className="grid gap-3">
                {tickets.map((x) => (
                  <Ticket key={x.id} ticket={x} now={now} timeZone={timeZone} canWrite={canWrite} busy={busy} onAction={onAction} />
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

function Ticket({ ticket, now, timeZone, canWrite, busy, onAction }: {
  ticket: QueueTicket; now: number; timeZone: string; canWrite: boolean; busy: boolean; onAction: (id: string, action: Action) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const time = (iso: string) => formatTime(iso, timeZone, locale)
  const pending = ticket.state === 'Waiting' || ticket.state === 'Called' || ticket.state === 'Skipped'
  const waited = Math.max(0, Math.floor((now - Date.parse(ticket.arrivedAt)) / 60_000))
  const level = waitLevel(waited)
  return (
    <li className={cn('rounded-card border border-line bg-surface p-3', ticket.state === 'Skipped' && 'opacity-70')}>
      <div className="flex items-start justify-between gap-2">
        <span className="whitespace-nowrap text-2xl font-bold tabular-nums text-brand">{ticket.code}</span>
        <div className="flex flex-wrap justify-end gap-1">
          {ticket.state === 'Skipped' && <Badge tone="warning">{t('queue.skipped')}</Badge>}
          {ticket.warning !== 'none' && (
            <Badge tone={ticket.warning === 'late' ? 'danger' : 'warning'}>
              <AlertTriangle size={12} aria-hidden />{t(`queue.warning.${ticket.warning}`, { n: ticket.delayMinutes })}
            </Badge>
          )}
        </div>
      </div>
      <Link to={`/patients/${ticket.patientId}`} className="mt-1 block truncate font-medium hover:underline">{ticket.patientName}</Link>
      <p className="truncate text-sm text-muted">{ticket.dentistName}</p>
      <dl className="mt-2 grid gap-1 text-sm">
        <div className="flex justify-between gap-2"><dt className="text-muted">{t('queue.promised')}</dt><dd className="tabular-nums">{time(ticket.startsAt)}</dd></div>
        {pending && (
          <div className="flex justify-between gap-2">
            <dt className="flex items-center gap-1 text-muted"><ClockIcon size={14} aria-hidden />{t('queue.waited')}</dt>
            <dd className={cn('tabular-nums', level === 'long' && 'text-warning', level === 'veryLong' && 'text-danger')}>{t('queue.minutes', { n: waited })}</dd>
          </div>
        )}
        {pending && ticket.estimatedStart && (
          <div className="flex justify-between gap-2">
            <dt className="text-muted">{t('queue.expected')}</dt>
            <dd className="tabular-nums">{time(ticket.estimatedStart)} · {t('queue.minutes', { n: ticket.estimatedWaitMinutes ?? 0 })}</dd>
          </div>
        )}
        {ticket.startedAt && <div className="flex justify-between gap-2"><dt className="text-muted">{t('queue.startedAt')}</dt><dd className="tabular-nums">{time(ticket.startedAt)}</dd></div>}
        {ticket.finishedAt && <div className="flex justify-between gap-2"><dt className="text-muted">{t('queue.finishedAt')}</dt><dd className="tabular-nums">{time(ticket.finishedAt)}</dd></div>}
        {ticket.place && (
          <div className="flex justify-between gap-2">
            <dt className="flex items-center gap-1 text-muted"><ChairIcon size={14} aria-hidden />{t('queue.place')}</dt>
            <dd className="truncate">{ticket.place}{ticket.callCount > 1 && ` · ${t('queue.calls', { n: ticket.callCount })}`}</dd>
          </div>
        )}
      </dl>
      {canWrite && ACTIONS[ticket.state].length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {ACTIONS[ticket.state].map((action, i) => (
            <Button key={action} type="button" variant={i === 0 ? 'primary' : 'secondary'} className="min-h-11" disabled={busy}
              onClick={() => onAction(ticket.id, action)}>
              {t(action === 'call' && ticket.state === 'Called' ? 'queue.actions.recall' : `queue.actions.${action}`)}
            </Button>
          ))}
        </div>
      )}
    </li>
  )
}
