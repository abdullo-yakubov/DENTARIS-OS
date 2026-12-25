import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, put } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { isoDay, type PayAttributionLine, type PayAttributions } from './types'

/** Which dentist each paid invoice line belongs to: the source of pay "by money received". Loaded only when opened. */
export function AttributionSection() {
  const { t } = useTranslation()
  const format = useFormat()
  const now = new Date()
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState(() => isoDay(new Date(now.getFullYear(), now.getMonth() - 1, 1)))
  const [to, setTo] = useState(() => isoDay(now))
  const query = useQuery({
    queryKey: ['payroll', 'attributions', from, to],
    queryFn: () => get<PayAttributions>(`/api/payroll/attributions?from=${from}&to=${to}`),
    enabled: open && from !== '' && to !== '',
  })

  return (
    <details className="mt-8" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer items-center text-lg font-semibold">{t('payroll.attr.title')}</summary>
      <p className="mb-3 text-sm text-muted">{t('payroll.attr.hint')}</p>
      <div className="mb-3 grid gap-3 sm:max-w-md sm:grid-cols-2">
        <Field label={t('payroll.attr.from')}>{(a) => <Input {...a} type="date" className="h-11" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
        <Field label={t('payroll.attr.to')}>{(a) => <Input {...a} type="date" min={from} className="h-11" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
      </div>
      {query.isError ? <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
        : !query.data ? <Skeleton className="h-32" />
        : query.data.invoices.length === 0 ? <Card><EmptyState title={t('payroll.attr.empty')} /></Card>
        : (
          <div className="space-y-3">
            {query.data.truncated && <p role="status" className="text-sm text-warning">{t('payroll.attr.truncated')}</p>}
            {query.data.invoices.map((i) => (
              <Card key={i.invoiceId} className="p-4">
                <h3 className="font-semibold">{t('payroll.attr.invoice', { number: i.number })}</h3>
                <p className="text-sm text-muted">{t('payroll.attr.received', { amount: format.money(i.received) })}</p>
                <ul className="divide-y divide-line">
                  {i.lines.map((l) => <LineRow key={`${l.lineId}-${l.version}`} line={l} dentists={query.data.dentists} />)}
                </ul>
              </Card>
            ))}
          </div>
        )}
    </details>
  )
}

function LineRow({ line, dentists }: { line: PayAttributionLine; dentists: PayAttributions['dentists'] }) {
  const { t } = useTranslation()
  const format = useFormat()
  const toast = useToast()
  const client = useQueryClient()
  const [dentistId, setDentistId] = useState(line.dentistId ?? '')
  const [reason, setReason] = useState('')
  const changed = dentistId !== (line.dentistId ?? '')
  // The first statement needs no reason; every later change does.
  const needsReason = line.version > 0
  const save = useMutation({
    mutationFn: () => put('/api/payroll/attributions', { invoiceLineId: line.lineId, dentistId: dentistId || null, reason: reason.trim() || null }),
    onSuccess: () => {
      // Drafts paid from money received become out of date, so everything under payroll is refetched.
      void client.invalidateQueries({ queryKey: ['payroll'] })
      toast.success(t('common.saved'))
    },
    onError: (e) => toast.error(errorMessage(e, t)),
  })

  return (
    <li className="space-y-2 py-3 text-sm">
      <p className="flex justify-between gap-3"><span className="min-w-0 break-words">{line.description}</span><span className="shrink-0 tabular-nums">{format.money(line.total)}</span></p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1">
          <Field label={t('payroll.attr.dentist')}>{(a) => (
            <Select {...a} className="h-11" value={dentistId} onChange={(e) => setDentistId(e.target.value)}>
              <option value="">{t('payroll.attr.none')}</option>
              {line.dentistId && !dentists.some((d) => d.id === line.dentistId) && <option value={line.dentistId}>{t('payroll.attr.former')}</option>}
              {dentists.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          )}</Field>
        </div>
        {changed && needsReason && (
          <div className="min-w-48 flex-1">
            <Field label={t('payroll.attr.reason')}>{(a) => <Input {...a} required maxLength={300} className="h-11" value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          </div>
        )}
        {changed && <Button className="h-11" disabled={needsReason && !reason.trim()} loading={save.isPending} onClick={() => save.mutate()}>{t('payroll.attr.save')}</Button>}
      </div>
    </li>
  )
}
