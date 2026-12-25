import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CopyIcon } from '@/components/icons'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, EmptyState, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { LANGS } from '@/i18n'
import { get, post } from '@/lib/api'
import { useAuth, P } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { intlLocale } from '@/lib/format'
import { fullName } from '@/lib/utils'
import { PatientPicker } from '../schedule/PatientPicker'
import { useClinic } from '../schedule/queries'
import { formatDateTime } from '../schedule/time'
import { externalLink } from './links'
import { CHANNELS, KINDS, STATUSES, type OutboxMessage, type PrepareResult, type RemindersResult, type Status } from './types'

const KEY = ['messages', 'outbox']

export function Outbox() {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const { can } = useAuth()
  const canWrite = can(P.appointmentsWrite)
  const [status, setStatus] = useState<Status | ''>('Prepared')
  const [adding, setAdding] = useState(false)
  const [closing, setClosing] = useState<{ id: string; status: 'Cancelled' | 'Failed' } | null>(null)
  const q = useQuery({
    queryKey: [...KEY, status], refetchInterval: 60_000,
    queryFn: () => get<OutboxMessage[]>(`/api/messages${status ? `?status=${status}` : ''}`),
  })
  const refresh = () => qc.invalidateQueries({ queryKey: KEY })
  const reminders = useMutation({
    mutationFn: () => post<RemindersResult>('/api/messages/reminders/prepare'),
    onSuccess: (r) => toast.success(t('messages.remindersDone', { ...r })),
    onError: (e) => toast.error(errorMessage(e, t)),
    onSettled: refresh,
  })
  const mark = useMutation({
    mutationFn: (v: { id: string; status: Status; reason?: string }) =>
      post(`/api/messages/${v.id}/status`, { status: v.status, reason: v.reason ?? null }),
    onSuccess: () => setClosing(null),
    onError: (e) => toast.error(errorMessage(e, t)),
    onSettled: refresh,
  })

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select aria-label={t('messages.statusFilter')} className="h-11 w-52" value={status} onChange={(e) => setStatus(e.target.value as Status | '')}>
          <option value="">{t('messages.allStatuses')}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{t(`messages.status.${s}`)}</option>)}
        </Select>
        {canWrite && (
          <>
            <Button type="button" variant="secondary" className="min-h-11" loading={reminders.isPending} onClick={() => reminders.mutate()}>{t('messages.prepareReminders')}</Button>
            <Button type="button" className="min-h-11" onClick={() => setAdding(true)}>{t('messages.newMessage')}</Button>
          </>
        )}
      </div>
      <p className="mb-3 text-sm text-muted">{t('messages.leavesSystem')}</p>

      {q.isError && !q.data ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data ? <Skeleton className="h-40" />
        : q.data.length === 0 ? <EmptyState title={t('messages.empty')} hint={t('messages.emptyHint')} />
        : (
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {q.data.map((m) => (
              <Row key={m.id} message={m} canWrite={canWrite} busy={mark.isPending}
                onSent={() => mark.mutate({ id: m.id, status: 'Sent' })} onClose={(next) => setClosing({ id: m.id, status: next })} />
            ))}
          </ul>
        )}

      {adding && <NewMessage onClose={() => setAdding(false)} onDone={refresh} />}
      {closing && (
        <ReasonDialog title={t(closing.status === 'Failed' ? 'messages.markFailed' : 'messages.cancelMessage')} busy={mark.isPending}
          onClose={() => setClosing(null)} onConfirm={(reason) => mark.mutate({ ...closing, reason })} />
      )}
    </section>
  )
}

function Row({ message: m, canWrite, busy, onSent, onClose }: {
  message: OutboxMessage; canWrite: boolean; busy: boolean; onSent: () => void; onClose: (status: 'Cancelled' | 'Failed') => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const { timeZone } = useClinic()
  const time = (iso: string) => formatDateTime(iso, timeZone, intlLocale(i18n.language))
  const open = m.status === 'Prepared'
  const copy = () => navigator.clipboard.writeText(m.body).then(
    () => toast.success(t('messages.copied')),
    () => toast.error(t('messages.copyFailed')),
  )
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Link to={`/patients/${m.patientId}`} className="font-medium hover:underline">{m.patientName}</Link>
          <Badge tone="brand">{t(`messages.channel.${m.channel}`)}</Badge>
          <Badge>{t(`messages.kind.${m.kind}`)}</Badge>
          <Badge tone={m.status === 'Sent' ? 'success' : m.status === 'Failed' ? 'danger' : 'neutral'}>{t(`messages.status.${m.status}`)}</Badge>
        </div>
        <span className="text-xs text-muted">{time(m.createdAt)}</span>
      </div>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm" lang={m.language}>{m.body}</p>
      <p className="mt-1 text-sm text-muted">{m.address}</p>
      {open && !m.canSendNow && <p className="mt-1 text-sm text-warning">{t('messages.notBefore', { time: time(m.notBefore) })}</p>}
      {m.statusChangedAt && (
        <p className="mt-1 text-xs text-muted">
          {[time(m.statusChangedAt), m.statusChangedByName, m.statusReason].filter(Boolean).join(' · ')}
        </p>
      )}
      {open && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="secondary" className="min-h-11" onClick={() => void copy()}><CopyIcon size={16} aria-hidden />{t('messages.copy')}</Button>
          {m.canSendNow && (
            <Button asChild variant="secondary" className="min-h-11">
              <a href={externalLink(m.channel, m.address, m.body)} target="_blank" rel="noopener noreferrer">{t(`messages.open.${m.channel}`)}</a>
            </Button>
          )}
          {canWrite && (
            <>
              <Button type="button" className="min-h-11" disabled={busy || !m.canSendNow} onClick={onSent}>{t('messages.markSent')}</Button>
              <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => onClose('Failed')}>{t('messages.markFailed')}</Button>
              <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => onClose('Cancelled')}>{t('messages.cancelMessage')}</Button>
            </>
          )}
        </div>
      )}
    </li>
  )
}

function ReasonDialog({ title, busy, onClose, onConfirm }: { title: string; busy: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')
  return (
    <Modal open onOpenChange={(open) => { if (!open) onClose() }} title={title}>
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); onConfirm(reason.trim()) }}>
        <Field label={t('messages.reason')}>
          {(a) => <Input {...a} className="h-11" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" className="min-h-11" loading={busy}>{title}</Button>
        </div>
      </form>
    </Modal>
  )
}

function NewMessage({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<void> }) {
  const { t } = useTranslation()
  const toast = useToast()
  const { can } = useAuth()
  const [patient, setPatient] = useState<{ id: string; name: string } | null>(null)
  const [kind, setKind] = useState<string>('FollowUp')
  const [channel, setChannel] = useState('')
  const [language, setLanguage] = useState('')
  const [amount, setAmount] = useState('')
  // reminders come from tomorrow's visits; debt texts carry amounts
  const kinds = KINDS.filter((k) => k !== 'Reminder' && (k !== 'Debt' || can(P.financeRead)))
  const ready = !!patient && (kind !== 'Debt' || Number(amount) > 0)

  const add = useMutation({
    mutationFn: () => post<PrepareResult>('/api/messages', {
      patientId: patient!.id, kind, channel: channel || null, language: language || null, amount: kind === 'Debt' ? Number(amount) : null,
    }),
    onSuccess: async (r) => {
      const text = t(`messages.outcome.${r.outcome}`)
      if (r.outcome !== 'Prepared') { toast.error(text); return }
      toast.success(text)
      await onDone()
      onClose()
    },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); if (ready) add.mutate() }

  return (
    <Modal open onOpenChange={(open) => { if (!open) onClose() }} title={t('messages.newMessage')} description={t('messages.newHint')}>
      <form className="grid gap-3" onSubmit={submit}>
        <PatientPicker selectedId={patient?.id ?? ''} selectedName={patient?.name ?? ''} onPick={(p) => setPatient({ id: p.id, name: fullName(p) })} />
        <Field label={t('messages.kindLabel')}>
          {(a) => <Select {...a} className="h-11" value={kind} onChange={(e) => setKind(e.target.value)}>{kinds.map((k) => <option key={k} value={k}>{t(`messages.kind.${k}`)}</option>)}</Select>}
        </Field>
        <Field label={t('messages.channelLabel')}>
          {(a) => (
            <Select {...a} className="h-11" value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="">{t('messages.auto')}</option>
              {CHANNELS.map((c) => <option key={c} value={c}>{t(`messages.channel.${c}`)}</option>)}
            </Select>
          )}
        </Field>
        <Field label={t('messages.languageLabel')}>
          {(a) => (
            <Select {...a} className="h-11" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="">{t('messages.auto')}</option>
              {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </Select>
          )}
        </Field>
        {kind === 'Debt' && (
          <Field label={t('messages.amount')}>
            {(a) => <Input {...a} className="h-11" type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" className="min-h-11" disabled={!ready} loading={add.isPending}>{t('messages.prepare')}</Button>
        </div>
      </form>
    </Modal>
  )
}
