import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Ban, CopyIcon, Lock, Plus, Printer, Trash2 } from '@/components/icons'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { api, get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { localDay, parseAmount, signed, statusTone, toCsv, type EmployeePay, type PayLine, type PayrollEmployee, type PayrollRun } from './types'

type Dialog = 'post' | 'reverse' | 'discard' | 'adjust' | null

/** "work total × percent = amount" and the other parts of one employee's pay, in words. */
function useExplain() {
  const { t } = useTranslation()
  const format = useFormat()
  return (l: PayLine) => {
    if (l.kind === 'Work')
      return t('payroll.workLine', { count: l.workCount ?? 0, base: format.money(l.baseAmount ?? 0), percent: format.number(l.percent ?? 0) })
    if (l.kind === 'Received' || l.kind === 'Refund')
      return t(l.kind === 'Received' ? 'payroll.receivedLine' : 'payroll.refundLine', { count: l.workCount ?? 0, base: format.money(l.baseAmount ?? 0), percent: format.number(l.percent ?? 0) })
    if (l.kind === 'ManualWork')
      return t('payroll.manualLine', { base: format.money(l.baseAmount ?? 0), percent: format.number(l.percent ?? 0), note: l.note ?? '' })
    return l.note ? `${t(`payroll.kinds.${l.kind}`)}: ${l.note}` : t(`payroll.kinds.${l.kind}`)
  }
}

export function PayrollRunPage() {
  const { t } = useTranslation()
  const format = useFormat()
  const explain = useExplain()
  const toast = useToast()
  const client = useQueryClient()
  const { id } = useParams()
  const manage = useAuth().can(P.payrollManage)
  const [dialog, setDialog] = useState<Dialog>(null)
  const query = useQuery({ queryKey: ['payroll', 'run', id], queryFn: () => get<PayrollRun>(`/api/payroll/runs/${id}`) })

  const done = (run: PayrollRun) => {
    client.setQueryData(['payroll', 'run', id], run)
    void client.invalidateQueries({ queryKey: ['payroll', 'runs'] })
    setDialog(null)
  }
  const failed = (e: unknown) => {
    toast.error(errorMessage(e, t))
    void query.refetch()
  }
  const action = useMutation({
    mutationFn: (name: 'post' | 'recalculate') => post<PayrollRun>(`/api/payroll/runs/${id}/${name}`, {}),
    onSuccess: done, onError: failed,
  })
  const remove = useMutation({
    mutationFn: (lineId: string) => api<PayrollRun>('DELETE', `/api/payroll/runs/${id}/adjustments/${lineId}`),
    onSuccess: done, onError: failed,
  })

  if (query.isError && !query.data) return <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
  if (!query.data) return <Skeleton className="h-64" />
  const run = query.data
  const draft = run.status === 'Draft'
  const period = `${format.date(localDay(run.periodStart))} – ${format.date(localDay(run.periodEnd))}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toCsv(run, t))
      toast.success(t('payroll.copied'))
    } catch { toast.error(t('payroll.copyFailed')) }
  }

  return (
    <div>
      <div className="print:hidden">
        <Link to="/payroll" className="inline-flex min-h-11 items-center gap-1 text-sm underline"><ArrowLeft className="size-4" />{t('common.back')}</Link>
        <PageHeader title={period} subtitle={run.note ?? undefined} actions={<Badge tone={statusTone[run.status]}>{t(`payroll.status.${run.status}`)}</Badge>} />

        <div className="mb-4 flex flex-wrap gap-2">
          {manage && draft && <>
            <Button variant="secondary" className="h-11" loading={action.isPending && action.variables === 'recalculate'} onClick={() => action.mutate('recalculate')}>{t('payroll.recalculate')}</Button>
            <Button variant="secondary" className="h-11" onClick={() => setDialog('adjust')}><Plus className="size-4" />{t('payroll.adjust')}</Button>
            <Button className="h-11" disabled={!run.canPost} onClick={() => setDialog('post')}><Lock className="size-4" />{t('payroll.post')}</Button>
            <Button variant="ghost" className="h-11" onClick={() => setDialog('discard')}><Trash2 className="size-4" />{t('payroll.discard')}</Button>
          </>}
          {manage && run.status === 'Posted' && <Button variant="danger" className="h-11" onClick={() => setDialog('reverse')}><Ban className="size-4" />{t('payroll.reverse')}</Button>}
          <Button variant="secondary" className="h-11" disabled={run.employees.length === 0} onClick={() => window.print()}><Printer className="size-4" />{t('payroll.print')}</Button>
          <Button variant="secondary" className="h-11" disabled={run.employees.length === 0} onClick={() => void copy()}><CopyIcon className="size-4" />{t('payroll.copyCsv')}</Button>
        </div>
        {manage && draft && !run.canPost && run.postBlockedReason && <p className="mb-4 text-sm text-muted">{t(`payroll.blocked.${run.postBlockedReason}`)}</p>}

        {run.stale && <p role="alert" className="mb-4 flex gap-2 rounded-card border border-warning/40 bg-warning/15 p-3 text-sm"><AlertTriangle className="size-4 shrink-0" />{t('payroll.stale')}</p>}
        {run.warnings.length > 0 && (
          <Card className="mb-4 p-4">
            <h2 className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-warning" />{t('payroll.warnings')}</h2>
            <ul className="space-y-1 text-sm">
              {run.warnings.map((w) => <li key={`${w.code}-${w.userId}`} className="break-words">{t(`payroll.warning.${w.code}`, { name: w.name ?? t('payroll.unknownEmployee'), count: w.count })}</li>)}
            </ul>
          </Card>
        )}

        <dl className="mb-4 space-y-1 text-sm text-muted">
          <div>{t('payroll.calculatedAt', { date: format.dateTime(run.calculatedAt) })}</div>
          {run.postedAt && <div>{t('payroll.postedBy', { date: format.dateTime(run.postedAt), name: run.postedByName ?? '—' })}</div>}
          {run.closedAt && <div>{t(run.status === 'Reversed' ? 'payroll.reversedBy' : 'payroll.discardedBy', { date: format.dateTime(run.closedAt), name: run.closedByName ?? '—' })} {run.closeReason}</div>}
        </dl>

        {run.employees.length === 0 ? <Card><EmptyState title={t('payroll.noLines')} hint={t('payroll.noLinesHint')} /></Card> : (
          <div className="space-y-3">
            {run.employees.map((e) => (
              <Card key={e.userId} className="p-4">
                <h2 className="mb-2 break-words font-semibold">{e.name}</h2>
                <ul className="divide-y divide-line text-sm">
                  {e.lines.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="min-w-0 break-words">{explain(l)}</span>
                      <span className="flex shrink-0 items-center gap-1 tabular-nums">
                        {format.money(signed(l))}
                        {manage && draft && (l.kind === 'Bonus' || l.kind === 'Deduction' || l.kind === 'ManualWork') && (
                          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('payroll.removeAdjustment')} disabled={remove.isPending} onClick={() => remove.mutate(l.id)}><Trash2 className="size-4" /></Button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className={`mt-2 flex justify-between border-t border-line pt-2 font-semibold ${e.total < 0 ? 'text-danger' : ''}`}><span>{t('payroll.total')}</span><span className="tabular-nums">{format.money(e.total)}</span></p>
              </Card>
            ))}
            <p className="flex justify-between px-4 text-lg font-semibold"><span>{t('payroll.grandTotal')}</span><span className="tabular-nums">{format.money(run.total)}</span></p>
          </div>
        )}
        {run.employees.some((e) => e.lines.some((l) => l.kind === 'Fixed')) && <p className="mt-3 text-sm text-muted">{t('payroll.fixedOnce')}</p>}
        <p className="mt-2 text-sm text-muted">{t('payroll.noTaxes')}</p>
      </div>

      <div className="hidden print:block">
        {run.employees.map((e) => <Payslip key={e.userId} run={run} employee={e} period={period} />)}
      </div>

      <Modal open={dialog === 'post'} onOpenChange={(o) => !o && setDialog(null)} title={t('payroll.post')} description={period}>
        <p className="mb-2 text-sm">{t('payroll.postConfirm', { total: format.money(run.total) })}</p>
        <p className="mb-2 text-sm font-medium">{t('payroll.noTransfer')}</p>
        {run.warnings.length > 0 && <p className="mb-2 text-sm text-warning">{t('payroll.postWarnings')}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" className="h-11" onClick={() => setDialog(null)}>{t('common.cancel')}</Button>
          <Button className="h-11" loading={action.isPending} onClick={() => action.mutate('post')}>{t('payroll.post')}</Button>
        </div>
      </Modal>
      <Modal open={dialog === 'adjust'} onOpenChange={(o) => !o && setDialog(null)} title={t('payroll.adjust')} description={period}>
        <AdjustmentForm run={run} onDone={done} />
      </Modal>
      <Modal open={dialog === 'reverse' || dialog === 'discard'} onOpenChange={(o) => !o && setDialog(null)}
        title={t(dialog === 'reverse' ? 'payroll.reverse' : 'payroll.discard')} description={t(dialog === 'reverse' ? 'payroll.reverseHint' : 'payroll.discardHint')}>
        {(dialog === 'reverse' || dialog === 'discard') && <ReasonForm runId={run.id} kind={dialog} onDone={done} />}
      </Modal>
    </div>
  )
}

/** One sheet per employee. Black on white whatever the theme; anything not posted is marked as such. */
function Payslip({ run, employee, period }: { run: PayrollRun; employee: EmployeePay; period: string }) {
  const { t } = useTranslation()
  const format = useFormat()
  const explain = useExplain()
  return (
    <article className="break-inside-avoid break-after-page text-black last:break-after-auto">
      <h2 className="text-xl font-semibold">{t('payroll.payslip')}</h2>
      {run.status !== 'Posted' && <p className="font-bold uppercase">{t(`payroll.notFinal.${run.status}`)}</p>}
      <p className="mt-1">{employee.name}</p>
      <p className="mb-3 text-sm">{period}</p>
      <table className="w-full text-sm">
        <tbody>
          {employee.lines.map((l) => <tr key={l.id} className="border-t border-black"><td className="py-1 pr-3">{explain(l)}</td><td className="text-right tabular-nums">{format.money(signed(l))}</td></tr>)}
          <tr className="border-t-2 border-black font-semibold"><td className="py-1">{t('payroll.total')}</td><td className="text-right tabular-nums">{format.money(employee.total)}</td></tr>
        </tbody>
      </table>
      <p className="mt-3 text-xs">{t('payroll.noTaxes')}</p>
      <div className="mt-12 grid grid-cols-2 gap-8 text-sm">
        <div className="border-t border-black pt-1">{t('payroll.signEmployee')}</div>
        <div className="border-t border-black pt-1">{t('payroll.signManager')}</div>
      </div>
    </article>
  )
}

function AdjustmentForm({ run, onDone }: { run: PayrollRun; onDone: (run: PayrollRun) => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [userId, setUserId] = useState('')
  const [kind, setKind] = useState('Bonus')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [workDate, setWorkDate] = useState(run.periodEnd)
  const manual = kind === 'ManualWork'
  const employees = useQuery({ queryKey: ['payroll', 'employees'], queryFn: () => get<PayrollEmployee[]>('/api/payroll/employees') })
  const add = useMutation({
    mutationFn: () => post<PayrollRun>(`/api/payroll/runs/${run.id}/adjustments`, { userId, kind, amount: parseAmount(amount), note: note.trim(), workDate: manual ? workDate : null }),
    onSuccess: onDone,
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const errors = fieldErrors(add.error)
  const valid = userId !== '' && note.trim() !== '' && parseAmount(amount) > 0
  const submit = (e: FormEvent) => { e.preventDefault(); if (valid) add.mutate() }

  if (employees.isError) return <ErrorState message={errorMessage(employees.error, t)} onRetry={() => void employees.refetch()} />
  if (!employees.data) return <Skeleton className="h-40" />
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label={t('payroll.employee')} error={errors.userId}>{(a) => (
        <Select {...a} required className="h-11" value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="" disabled>—</option>
          {employees.data.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}
        </Select>
      )}</Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('payroll.adjustmentKind')} error={errors.kind}>{(a) => (
          <Select {...a} className="h-11" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="Bonus">{t('payroll.kinds.Bonus')}</option>
            <option value="Deduction">{t('payroll.kinds.Deduction')}</option>
            <option value="ManualWork">{t('payroll.kinds.ManualWork')}</option>
          </Select>
        )}</Field>
        <Field label={t(manual ? 'payroll.workPrice' : 'payroll.amount')} error={errors.amount}>{(a) => <Input {...a} inputMode="decimal" required className="h-11" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
      </div>
      {manual && (
        <Field label={t('payroll.workDate')} error={errors.workDate} hint={t('payroll.manualHint')}>
          {(a) => <Input {...a} type="date" required min={run.periodStart} max={run.periodEnd} className="h-11" value={workDate} onChange={(e) => setWorkDate(e.target.value)} />}
        </Field>
      )}
      <Field label={t(manual ? 'payroll.workNote' : 'payroll.reason')} error={errors.note} hint={t('payroll.noClinicalData')}>{(a) => <Input {...a} required maxLength={300} className="h-11" value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <Button type="submit" className="h-11 w-full" disabled={!valid} loading={add.isPending}>{t('common.save')}</Button>
    </form>
  )
}

function ReasonForm({ runId, kind, onDone }: { runId: string; kind: 'reverse' | 'discard'; onDone: (run: PayrollRun) => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [reason, setReason] = useState('')
  const send = useMutation({
    mutationFn: () => post<PayrollRun>(`/api/payroll/runs/${runId}/${kind}`, { reason: reason.trim() }),
    onSuccess: onDone,
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); if (reason.trim()) send.mutate() }
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label={t('payroll.reason')} error={fieldErrors(send.error).reason}>{(a) => <Textarea {...a} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      <Button type="submit" variant="danger" className="h-11 w-full" disabled={!reason.trim()} loading={send.isPending}>{t(`payroll.${kind}`)}</Button>
    </form>
  )
}
