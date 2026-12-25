import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardList, Printer, X } from '@/components/icons'
import { Button, Card } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { formatNumber, groupOrder, orderText, type Forecast, type Urgency } from './forecast'
import { intlLocale } from '@/lib/format'

/** The only part of the page that reaches paper: what to order, with quantities where the data supports them. */
export function OrderList({ rows, onClose }: { rows: Forecast[]; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const [soon, setSoon] = useState(false)
  const groups = groupOrder(rows, soon)
  const title = (status: Urgency) => t(`stock.statuses.${status}`)
  const heading = `${t('stock.list.title')} ${t('stock.list.date', { date: new Date().toLocaleDateString(intlLocale(i18n.language)) })}`
  const quantity = (r: Forecast) => (r.suggestedOrder === null ? t('stock.list.manual') : `${formatNumber(r.suggestedOrder, i18n.language)} ${r.unit}`)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(orderText(heading, groups, title, quantity))
      toast.success(t('stock.list.copied'))
    } catch { toast.error(t('stock.list.copyFailed')) }
  }
  return (
    <Card className="mb-4 p-4 print:border-0 print:text-black print:shadow-none">
      <div className="mb-3 flex items-start justify-between gap-2">
        <h2 className="text-lg font-semibold">{heading}</h2>
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 print:hidden" aria-label={t('stock.list.close')} onClick={onClose}><X size={18} /></Button>
      </div>
      <label className="mb-2 flex min-h-11 items-center gap-2 text-sm print:hidden"><input type="checkbox" checked={soon} onChange={(e) => setSoon(e.target.checked)} />{t('stock.list.includeSoon')}</label>
      {groups.length === 0 ? <p className="text-sm text-muted">{t('stock.list.empty')}</p> : groups.map((g) => (
        <section key={g.status} className="mt-3">
          <h3 className={`text-sm font-semibold ${g.status === 'order_soon' ? 'text-warning' : 'text-danger'} print:text-black`}>{title(g.status)} · {g.rows.length}</h3>
          <ul className="divide-y divide-line text-sm">
            {g.rows.map((r) => <li key={r.itemId} className="flex flex-wrap justify-between gap-2 py-2"><span className="min-w-0 break-words">{r.name}</span><span className="font-semibold tabular-nums">{quantity(r)}</span></li>)}
          </ul>
        </section>))}
      {groups.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2 print:hidden">
          <Button className="h-11" onClick={() => void copy()}><ClipboardList size={16} />{t('stock.list.copy')}</Button>
          <Button className="h-11" variant="secondary" onClick={() => window.print()}><Printer size={16} />{t('stock.list.print')}</Button>
        </div>)}
    </Card>
  )
}
