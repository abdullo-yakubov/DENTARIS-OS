import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { Button, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { errorMessage } from '@/lib/errors'

interface Shift {
  id: string; openedAt: string; openingAmount: number; closedAt: string | null; expectedAmount: number | null; countedAmount: number | null
  difference: number | null; cashIn: number; cashOut: number; note: string | null
}
interface Expense { id: string; category: string; amount: number; method: string; spentAt: string; description: string; shiftId: string | null; voided: boolean }
const money = (v: number | null) => (v ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Printable Z-report: "Print / Save as PDF" uses the browser, so Cyrillic and Tajik text render with system fonts. */
export function ZReportPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const shifts = useQuery({ queryKey: ['cash', 'shifts'], queryFn: () => get<Shift[]>('/api/cash/shifts') })
  const expenses = useQuery({ queryKey: ['cash', 'expenses'], queryFn: () => get<Expense[]>('/api/cash/expenses') })
  const shift = shifts.data?.find((s) => s.id === id)

  if (shifts.isError) return <ErrorState message={errorMessage(shifts.error, t)} onRetry={() => void shifts.refetch()} />
  if (!shifts.data || expenses.isPending) return <Skeleton className="h-64" />
  if (!shift) return <ErrorState message={t('cash.shiftNotFound')} />
  const rows = (expenses.data ?? []).filter((e) => e.shiftId === shift.id && !e.voided)

  const lines: [string, string][] = [
    [t('cash.opened'), new Date(shift.openedAt).toLocaleString()],
    [t('cash.closedAt'), shift.closedAt ? new Date(shift.closedAt).toLocaleString() : '—'],
    [t('cash.opening'), money(shift.openingAmount)], [t('cash.cashIn'), money(shift.cashIn)], [t('cash.cashOut'), money(shift.cashOut)],
    [t('cash.expected'), money(shift.expectedAmount)], [t('cash.counted'), shift.countedAmount == null ? '—' : money(shift.countedAmount)],
    [t('cash.difference'), shift.difference == null ? '—' : money(shift.difference)],
  ]
  return (
    <div>
      <div className="print:hidden">
        <PageHeader title={t('cash.zReport')} subtitle={t('cash.zReportHint')}
          actions={<div className="flex gap-2"><Link to="/cash" className="inline-flex h-10 items-center px-3 text-sm underline">{t('common.back')}</Link>
            <Button onClick={() => window.print()}><Printer className="size-4" />{t('cash.print')}</Button></div>} />
      </div>
      <article className="mx-auto max-w-2xl rounded-xl border border-line bg-surface p-6 print:border-0 print:p-0 print:text-black">
        <h2 className="mb-1 text-xl font-semibold">{t('cash.zReport')}</h2>
        <p className="mb-4 text-xs text-muted">{shift.id}</p>
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
          {lines.map(([k, v]) => (<div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="text-right font-medium tabular-nums">{v}</dd></div>))}
        </dl>
        {shift.note && <p className="mt-3 text-sm"><span className="text-muted">{t('cash.note')}: </span>{shift.note}</p>}
        <h3 className="mb-2 mt-6 font-semibold">{t('cash.expenses')}</h3>
        {rows.length === 0 ? <p className="text-sm text-muted">{t('cash.noExpenses')}</p> : (
          <table className="w-full text-sm">
            <tbody>{rows.map((e) => (<tr key={e.id} className="border-t border-line"><td className="py-1">{new Date(e.spentAt).toLocaleString()}</td><td>{t(`cash.categories.${e.category}`)}</td><td>{e.description}</td><td className="text-right tabular-nums">{money(e.amount)}</td></tr>))}</tbody>
          </table>
        )}
        <div className="mt-10 grid grid-cols-2 gap-8 text-sm"><div className="border-t border-black pt-1">{t('cash.cashier')}</div><div className="border-t border-black pt-1">{t('cash.manager')}</div></div>
      </article>
    </div>
  )
}
