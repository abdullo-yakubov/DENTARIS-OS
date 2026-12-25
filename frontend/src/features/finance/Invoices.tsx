import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, ReceiptText, Trash2 } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { EmptyLine } from '@/features/patients/EmptyLine'
import type { Invoice, InvoiceStatus, InvoiceSummary, PaymentMethod } from '@/lib/types'
import { intlLocale } from '@/lib/format'

const TONE: Record<InvoiceStatus, 'warning' | 'success' | 'neutral'> = { Draft: 'warning', Issued: 'success', Voided: 'neutral' }
const METHODS: PaymentMethod[] = ['Cash', 'Card', 'Transfer']

function useMoney() {
  const { i18n } = useTranslation()
  return (v: number, cur: string) => {
    try { return new Intl.NumberFormat(i18n.language, { style: 'currency', currency: cur }).format(v) } catch { return `${v.toFixed(2)} ${cur}` }
  }
}

/** Idempotency keys are generated once per submitted intent so a retry never double-posts. */
const newKey = () => crypto.randomUUID()

export function Invoices({ patientId }: { patientId: string }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const money = useMoney()
  const [creating, setCreating] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const q = useQuery({ queryKey: ['invoices', patientId], queryFn: () => get<InvoiceSummary[]>(`/api/invoices?patientId=${patientId}`) })

  return (
    <Card className="mt-4 p-5 [&_button]:whitespace-nowrap">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('invoices.title')}</h2>
        {can(P.financeWrite) && <Button size="sm" className="h-11 whitespace-nowrap" onClick={() => setCreating(true)}><ReceiptText size={16} /> {t('invoices.new')}</Button>}
      </div>
      {q.isLoading ? <Skeleton className="h-20 w-full" />
        : q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data?.length ? <EmptyLine text={t('invoices.empty')} />
        : <ul className="divide-y divide-line">
            {q.data.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <span className="font-medium">{t('invoices.number')} {i.number}</span>{' '}
                  <Badge tone={TONE[i.status]}>{t(`invoices.statuses.${i.status}`)}</Badge>
                  <p className="text-xs text-muted">
                    {new Date(i.createdAt).toLocaleDateString(intlLocale(i18n.language))} · {t('invoices.total')} {money(i.total, i.currency)} · {t('invoices.balance')} {money(i.balance, i.currency)}
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setOpenId(i.id)}>{t('invoices.open')}</Button>
              </li>
            ))}
          </ul>}
      {creating && <CreateDialog patientId={patientId} onClose={() => setCreating(false)} onCreated={setOpenId} />}
      {openId && <InvoiceDialog patientId={patientId} id={openId} onClose={() => setOpenId(null)} />}
    </Card>
  )
}

interface LineDraft { description: string; quantity: string; unitPrice: string; tooth: string }
const emptyLine = (): LineDraft => ({ description: '', quantity: '1', unitPrice: '', tooth: '' })

function CreateDialog({ patientId, onClose, onCreated }: { patientId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const { t } = useTranslation()
  const toast = useToast(); const qc = useQueryClient()
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()])
  const set = (i: number, patch: Partial<LineDraft>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)))
  const m = useMutation({
    mutationFn: () => post<Invoice>('/api/invoices', {
      patientId,
      lines: lines.map((l) => ({ description: l.description.trim(), quantity: Number(l.quantity), unitPrice: Number(l.unitPrice), tooth: l.tooth ? Number(l.tooth) : null })),
    }),
    onSuccess: (inv) => { void qc.invalidateQueries({ queryKey: ['invoices', patientId] }); onClose(); onCreated(inv.id) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={t('invoices.new')}>
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-12 gap-2 rounded-md border border-line p-2">
            <div className="col-span-12"><Field label={t('invoices.description')}>{(a) => <Input {...a} required maxLength={200} value={l.description} onChange={(e) => set(i, { description: e.target.value })} />}</Field></div>
            <div className="col-span-4"><Field label={t('invoices.quantity')}>{(a) => <Input {...a} required type="number" min="0.01" step="0.01" value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} />}</Field></div>
            <div className="col-span-5"><Field label={t('invoices.unitPrice')}>{(a) => <Input {...a} required type="number" min="0" step="0.01" value={l.unitPrice} onChange={(e) => set(i, { unitPrice: e.target.value })} />}</Field></div>
            <div className="col-span-3"><Field label={t('invoices.tooth')}>{(a) => <Input {...a} type="number" min="11" max="85" value={l.tooth} onChange={(e) => set(i, { tooth: e.target.value })} />}</Field></div>
            {lines.length > 1 && <div className="col-span-12 flex justify-end"><Button type="button" size="sm" variant="ghost" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))}><Trash2 size={14} /> {t('invoices.removeLine')}</Button></div>}
          </div>
        ))}
        <Button type="button" variant="secondary" size="sm" onClick={() => setLines((ls) => [...ls, emptyLine()])}><Plus size={14} /> {t('invoices.addLine')}</Button>
        <div className="flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap"><Button type="button" variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" loading={m.isPending}>{t('common.create')}</Button></div>
      </form>
    </Modal>
  )
}

type Mode = 'view' | 'pay' | 'void' | { reverse: string }

function InvoiceDialog({ patientId, id, onClose }: { patientId: string; id: string; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth(); const toast = useToast(); const qc = useQueryClient(); const money = useMoney()
  const [mode, setMode] = useState<Mode>('view')
  const [amount, setAmount] = useState(''); const [method, setMethod] = useState<PaymentMethod>('Cash'); const [reason, setReason] = useState('')
  const [key, setKey] = useState(newKey)
  const base = `/api/invoices/${id}`
  const q = useQuery({ queryKey: ['invoice', id], queryFn: () => get<Invoice>(base) })
  const done = () => {
    setMode('view'); setReason(''); setAmount(''); setKey(newKey())
    void qc.invalidateQueries({ queryKey: ['invoice', id] }); void qc.invalidateQueries({ queryKey: ['invoices', patientId] })
  }
  const opts = { onSuccess: done, onError: (e: unknown) => toast.error(errorMessage(e, t)) }
  const issue = useMutation({ mutationFn: () => post(`${base}/issue`), ...opts })
  const voidIt = useMutation({ mutationFn: () => post(`${base}/void`, { reason }), ...opts })
  const pay = useMutation({ mutationFn: () => post(`${base}/payments`, { amount: Number(amount), method, idempotencyKey: key }), ...opts })
  const reverse = useMutation({ mutationFn: (pid: string) => post(`${base}/payments/${pid}/reverse`, { reason, idempotencyKey: key }), ...opts })

  const inv = q.data
  const canWrite = can(P.financeWrite)
  const fmt = (d: string) => new Date(d).toLocaleString(intlLocale(i18n.language))
  const reversed = new Set(inv?.payments.filter((p) => p.kind === 'Reversal').map((p) => p.reversesPaymentId))

  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose() }} title={inv ? `${t('invoices.number')} ${inv.number}` : t('invoices.title')} description={inv ? t(`invoices.statuses.${inv.status}`) : undefined}>
      {q.isLoading ? <Skeleton className="h-32 w-full" /> : q.isError || !inv ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : (
        <div className="grid gap-4">
          <div>
            <h3 className="mb-1 text-sm font-semibold">{t('invoices.lines')}</h3>
            <ul className="divide-y divide-line text-sm">
              {inv.lines.map((l) => (
                <li key={l.id} className="flex justify-between gap-2 py-1.5">
                  <span>{l.description}{l.tooth != null && <span className="text-muted"> · {t('chart.tooth')} {l.tooth}</span>} <span className="text-muted">× {l.quantity}</span></span>
                  <span className="tabular-nums">{money(l.total, inv.currency)}</span>
                </li>))}
            </ul>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 text-sm tabular-nums">
              <dt className="text-muted">{t('invoices.total')}</dt><dd className="text-right">{money(inv.total, inv.currency)}</dd>
              <dt className="text-muted">{t('invoices.paid')}</dt><dd className="text-right">{money(inv.paid, inv.currency)}</dd>
              <dt className="font-semibold">{t('invoices.balance')}</dt><dd className="text-right font-semibold">{money(inv.balance, inv.currency)}</dd>
            </dl>
            {inv.voidReason && <p className="mt-2 text-sm"><b>{t('invoices.voidReason')}:</b> {inv.voidReason}</p>}
            {inv.status !== 'Draft' && <p className="mt-2 text-xs text-muted">{t('invoices.immutableNote')}</p>}
          </div>

          {mode === 'view' && canWrite && inv.status !== 'Voided' && (
            <div className="flex flex-wrap gap-2 [&>button]:whitespace-nowrap">
              {inv.status === 'Draft' && <Button loading={issue.isPending} onClick={() => issue.mutate()}>{t('invoices.issue')}</Button>}
              {inv.status === 'Issued' && inv.balance > 0 && <Button onClick={() => { setKey(newKey()); setMode('pay') }}>{t('invoices.pay')}</Button>}
              {(inv.status === 'Draft' || inv.paid === 0) && <Button variant="ghost" onClick={() => { setReason(''); setMode('void') }}>{t('invoices.void')}</Button>}
            </div>)}

          {mode === 'pay' && (
            <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); pay.mutate() }}>
              <Field label={t('invoices.amount')}>{(a) => <Input {...a} required type="number" min="0.01" max={inv.balance} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
              <Field label={t('invoices.method')}>{(a) => <Select {...a} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>{METHODS.map((x) => <option key={x} value={x}>{t(`invoices.methods.${x}`)}</option>)}</Select>}</Field>
              <div className="flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap"><Button type="button" variant="ghost" onClick={() => setMode('view')}>{t('common.cancel')}</Button><Button type="submit" loading={pay.isPending}>{t('invoices.pay')}</Button></div>
            </form>)}

          {mode === 'void' && (
            <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); voidIt.mutate() }}>
              <Field label={t('invoices.voidReason')}>{(a) => <Input {...a} required value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
              <div className="flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap"><Button type="button" variant="ghost" onClick={() => setMode('view')}>{t('common.cancel')}</Button><Button type="submit" loading={voidIt.isPending}>{t('invoices.void')}</Button></div>
            </form>)}

          {typeof mode === 'object' && (
            <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); reverse.mutate(mode.reverse) }}>
              <Field label={t('invoices.reverseReason')}>{(a) => <Input {...a} required value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
              <div className="flex flex-wrap justify-end gap-2 [&>button]:whitespace-nowrap"><Button type="button" variant="ghost" onClick={() => setMode('view')}>{t('common.cancel')}</Button><Button type="submit" loading={reverse.isPending}>{t('invoices.reverse')}</Button></div>
            </form>)}

          <div>
            <h3 className="mb-1 text-sm font-semibold">{t('invoices.payments')}</h3>
            {!inv.payments.length ? <p className="text-sm text-muted">{t('invoices.noPayments')}</p> : (
              <ul className="divide-y divide-line text-sm">
                {inv.payments.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <div>
                      <span className="tabular-nums">{money(p.kind === 'Reversal' ? -p.amount : p.amount, inv.currency)}</span>{' '}
                      <Badge tone={p.kind === 'Reversal' ? 'warning' : 'success'}>{p.kind === 'Reversal' ? t('invoices.reversal') : t(`invoices.methods.${p.method}`, p.method)}</Badge>
                      <p className="text-xs text-muted">{fmt(p.createdAt)}{p.reason && <> · {p.reason}</>}</p>
                    </div>
                    {canWrite && p.kind === 'Payment' && !reversed.has(p.id) && inv.status === 'Issued' && mode === 'view' && (
                      <Button size="sm" variant="ghost" onClick={() => { setReason(''); setKey(newKey()); setMode({ reverse: p.id }) }}>{t('invoices.reverse')}</Button>)}
                  </li>))}
              </ul>)}
          </div>
        </div>)}
    </Modal>
  )
}
