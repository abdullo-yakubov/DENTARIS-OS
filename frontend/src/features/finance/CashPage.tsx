import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Banknote, Ban, Download, Lock, Printer, Plus, Unlock } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { ApiError, get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { useFormat } from '@/lib/format'

interface Shift {
  id: string; openedAt: string; openingAmount: number; closedAt: string | null; expectedAmount: number | null; countedAmount: number | null
  difference: number | null; cashIn: number; cashOut: number; note: string | null
}
interface Expense { id: string; category: string; amount: number; method: string; spentAt: string; description: string; shiftId: string | null; voided: boolean; voidReason: string | null }

const CATEGORIES = ['Rent', 'Utilities', 'Supplies', 'Salary', 'Marketing', 'Equipment', 'Other']
const METHODS = ['Cash', 'Card', 'Transfer']

function useRefresh() {
  const qc = useQueryClient()
  return () => { void qc.invalidateQueries({ queryKey: ['cash'] }) }
}

export function CashPage() {
  const { t } = useTranslation()
  const { money, date, dateTime } = useFormat()
  const { can } = useAuth()
  const write = can(P.financeWrite)
  const [opening, setOpening] = useState(false)
  const [closing, setClosing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [voiding, setVoiding] = useState<Expense | null>(null)
  const current = useQuery({ queryKey: ['cash', 'current'], queryFn: async () => (await get<Shift | undefined>('/api/cash/current')) ?? null })
  const shifts = useQuery({ queryKey: ['cash', 'shifts'], queryFn: () => get<Shift[]>('/api/cash/shifts') })
  const expenses = useQuery({ queryKey: ['cash', 'expenses'], queryFn: () => get<Expense[]>('/api/cash/expenses') })
  const cur = current.data

  return (
    <div>
      <PageHeader title={t('cash.title')} subtitle={t('cash.subtitle')}
        actions={write ? (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setAdding(true)}><Plus className="size-4" />{t('cash.addExpense')}</Button>
            {cur ? <Button onClick={() => setClosing(true)}><Lock className="size-4" />{t('cash.close')}</Button>
              : <Button onClick={() => setOpening(true)} disabled={current.isLoading}><Unlock className="size-4" />{t('cash.open')}</Button>}
          </div>
        ) : undefined} />

      {current.isError ? <ErrorState message={errorMessage(current.error, t)} onRetry={() => void current.refetch()} /> : current.isLoading ? <Skeleton className="h-32" /> : (
        <Card className="p-4">
          <div className="flex items-center gap-2 text-lg font-semibold"><Banknote className="size-5 text-brand-600" />{t('cash.currentShift')}
            <Badge tone={cur ? 'success' : 'neutral'}>{cur ? t('cash.isOpen') : t('cash.noShift')}</Badge></div>
          {cur ? (
            <dl className="mt-3 grid gap-3 sm:grid-cols-4">
              <Stat label={t('cash.opening')} value={money(cur.openingAmount)} />
              <Stat label={t('cash.cashIn')} value={`+ ${money(cur.cashIn)}`} />
              <Stat label={t('cash.cashOut')} value={`− ${money(cur.cashOut)}`} />
              <Stat label={t('cash.expected')} value={money(cur.expectedAmount ?? 0)} strong />
            </dl>
          ) : <p className="mt-2 text-sm text-slate-500">{t('cash.noShiftHint')}</p>}
        </Card>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">{t('cash.expenses')}</h2>
        {expenses.isError ? <ErrorState message={errorMessage(expenses.error, t)} onRetry={() => void expenses.refetch()} /> : !expenses.data ? <Skeleton className="h-24" /> :
          expenses.data.length === 0 ? <EmptyState title={t('cash.noExpenses')} /> : (
            <Card className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-slate-500">
                  <th className="p-3">{t('cash.date')}</th><th className="p-3">{t('cash.category')}</th><th className="p-3">{t('cash.description')}</th>
                  <th className="p-3">{t('cash.method')}</th><th className="p-3 text-right">{t('cash.amount')}</th><th className="p-3" />
                </tr></thead>
                <tbody>
                  {expenses.data.map((e) => (
                    <tr key={e.id} className={`border-t border-slate-200 dark:border-slate-700 ${e.voided ? 'text-slate-400 line-through' : ''}`}>
                      <td className="p-3">{date(e.spentAt)}</td>
                      <td className="p-3">{t(`cash.categories.${e.category}`)}</td>
                      <td className="p-3">{e.description}{e.voided && <span className="ml-2 no-underline"><Badge tone="danger">{t('cash.voided')}</Badge></span>}</td>
                      <td className="p-3">{t(`cash.methods.${e.method}`)}</td>
                      <td className="p-3 text-right tabular-nums">{money(e.amount)}</td>
                      <td className="p-3 text-right">{write && !e.voided && <Button size="sm" variant="ghost" onClick={() => setVoiding(e)}><Ban className="size-4" />{t('cash.void')}</Button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">{t('cash.history')}</h2>
        {shifts.isError ? <ErrorState message={errorMessage(shifts.error, t)} onRetry={() => void shifts.refetch()} /> : !shifts.data ? <Skeleton className="h-24" /> :
          shifts.data.filter((s) => s.closedAt).length === 0 ? <EmptyState title={t('cash.noHistory')} /> : (
            <Card className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-slate-500">
                  <th className="p-3">{t('cash.opened')}</th><th className="p-3 text-right">{t('cash.opening')}</th><th className="p-3 text-right">{t('cash.expected')}</th>
                  <th className="p-3 text-right">{t('cash.counted')}</th><th className="p-3 text-right">{t('cash.difference')}</th><th className="p-3"><span className="sr-only">{t('cash.export')}</span></th>
                </tr></thead>
                <tbody>
                  {shifts.data.filter((s) => s.closedAt).map((s) => (
                    <tr key={s.id} className="border-t border-slate-200 dark:border-slate-700">
                      <td className="p-3">{dateTime(s.openedAt)}</td>
                      <td className="p-3 text-right tabular-nums">{money(s.openingAmount)}</td>
                      <td className="p-3 text-right tabular-nums">{money(s.expectedAmount ?? 0)}</td>
                      <td className="p-3 text-right tabular-nums">{money(s.countedAmount ?? 0)}</td>
                      <td className={`p-3 text-right tabular-nums ${(s.difference ?? 0) < 0 ? 'text-rose-600' : (s.difference ?? 0) > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{money(s.difference ?? 0)}</td>
                      <td className="p-3 text-right"><a className="inline-flex items-center gap-1 text-brand-600 hover:underline" href={`/api/cash/shifts/${s.id}/export.xlsx`} download><Download className="size-4" aria-hidden />{t('cash.exportExcel')}</a>
                        <Link className="ml-3 inline-flex items-center gap-1 text-brand-600 hover:underline" to={`/cash/shifts/${s.id}/print`}><Printer className="size-4" aria-hidden />PDF</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
      </section>

      <OpenDialog open={opening} onOpenChange={setOpening} />
      <CloseDialog open={closing} onOpenChange={setClosing} expected={cur?.expectedAmount ?? 0} />
      <ExpenseDialog open={adding} onOpenChange={setAdding} />
      <VoidDialog item={voiding} onClose={() => setVoiding(null)} />
    </div>
  )
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div><dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt><dd className={`tabular-nums ${strong ? 'text-xl font-bold' : 'text-lg font-semibold'}`}>{value}</dd></div>
}

function useSave(path: string, body: () => unknown, done: () => void) {
  const { t } = useTranslation()
  const toast = useToast()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: () => post(path, body()),
    onSuccess: () => { toast.success(t('common.saved')); refresh(); done() },
    onError: (e) => toast.error(e instanceof ApiError && e.status === 409 ? t('cash.conflict') : errorMessage(e, t)),
  })
}

function OpenDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation()
  const [amount, setAmount] = useState('0')
  const m = useSave('/api/cash/open', () => ({ openingAmount: Number(amount) }), () => onOpenChange(false))
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('cash.open')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <Field label={t('cash.opening')}>{(a) => <Input {...a} type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
        <Button type="submit" disabled={m.isPending || amount === '' || Number(amount) < 0}>{t('cash.open')}</Button>
      </form>
    </Modal>
  )
}

function CloseDialog({ open, onOpenChange, expected }: { open: boolean; onOpenChange: (o: boolean) => void; expected: number }) {
  const { t } = useTranslation()
  const { money } = useFormat()
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const diff = counted === '' ? null : Number(counted) - expected
  const m = useSave('/api/cash/close', () => ({ countedAmount: Number(counted), note: note.trim() || null }), () => { setCounted(''); setNote(''); onOpenChange(false) })
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('cash.close')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <div className="text-sm text-slate-500">{t('cash.expected')}: <b className="tabular-nums">{money(expected)}</b></div>
        <Field label={t('cash.counted')}>{(a) => <Input {...a} type="number" min="0" step="0.01" value={counted} onChange={(e) => setCounted(e.target.value)} />}</Field>
        {diff !== null && <div className={`text-sm font-medium ${diff === 0 ? 'text-emerald-600' : diff < 0 ? 'text-rose-600' : 'text-amber-600'}`}>{t('cash.difference')}: {money(diff)}</div>}
        <Field label={t('cash.note')}>{(a) => <Input {...a} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <Button type="submit" disabled={m.isPending || counted === '' || Number(counted) < 0}>{t('cash.close')}</Button>
      </form>
    </Modal>
  )
}

function ExpenseDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation()
  const [category, setCategory] = useState('Supplies')
  const [method, setMethod] = useState('Cash')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const m = useSave('/api/cash/expenses', () => ({ category, method, amount: Number(amount), description: description.trim() }), () => { setAmount(''); setDescription(''); onOpenChange(false) })
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('cash.addExpense')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('cash.category')}>{(a) => <Select {...a} value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c} value={c}>{t(`cash.categories.${c}`)}</option>)}</Select>}</Field>
          <Field label={t('cash.method')} hint={method === 'Cash' ? t('cash.cashHint') : undefined}>{(a) => <Select {...a} value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((c) => <option key={c} value={c}>{t(`cash.methods.${c}`)}</option>)}</Select>}</Field>
        </div>
        <Field label={t('cash.amount')}>{(a) => <Input {...a} type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
        <Field label={t('cash.description')}>{(a) => <Input {...a} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
        <Button type="submit" disabled={m.isPending || !(Number(amount) > 0) || !description.trim()}>{t('common.save')}</Button>
      </form>
    </Modal>
  )
}

function VoidDialog({ item, onClose }: { item: Expense | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { money } = useFormat()
  const [reason, setReason] = useState('')
  const m = useSave(`/api/cash/expenses/${item?.id}/void`, () => ({ reason: reason.trim() }), () => { setReason(''); onClose() })
  return (
    <Modal open={!!item} onOpenChange={(o) => { if (!o) onClose() }} title={t('cash.void')}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <div className="text-sm">{item?.description} — <b className="tabular-nums">{item ? money(item.amount) : ''}</b></div>
        <Field label={t('cash.reason')}>{(a) => <Input {...a} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <Button type="submit" variant="danger" disabled={m.isPending || !reason.trim()}>{t('cash.void')}</Button>
      </form>
    </Modal>
  )
}
