import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, ClockIcon, Minus, XCircle, type LucideIcon } from '@/components/icons'
import { Badge, Card } from '@/components/ui/primitives'
import { cn } from '@/lib/utils'
import { formatDate, formatNumber, type Forecast, type ForecastStatus } from './forecast'

/** The bar is full when stock covers the ordering horizon. */
const BAR_DAYS = 30

const looks: Record<ForecastStatus, { icon: LucideIcon; tone: 'danger' | 'warning' | 'success' | 'neutral'; bar: string }> = {
  out: { icon: XCircle, tone: 'danger', bar: 'bg-danger' },
  order_now: { icon: AlertTriangle, tone: 'danger', bar: 'bg-danger' },
  order_soon: { icon: ClockIcon, tone: 'warning', bar: 'bg-warning' },
  ok: { icon: CheckCircle2, tone: 'success', bar: 'bg-success' },
  no_data: { icon: Minus, tone: 'neutral', bar: 'bg-line' },
}

/** A table from md up; stacked cards with their own labels on narrow screens. */
export function ForecastTable({ rows, expired, actions }: { rows: Forecast[]; expired: (itemId: string) => number; actions: (row: Forecast) => ReactNode }) {
  const { t, i18n } = useTranslation()
  const n = (v: number) => formatNumber(v, i18n.language)
  const label = (key: string) => <span className="block text-xs text-muted md:hidden">{t(key)}</span>
  return (
    <Card className="p-0 md:overflow-x-auto">
      <table className="block w-full text-sm md:table">
        <thead className="hidden text-left text-xs text-muted md:table-header-group">
          <tr>
            {['inventory.name', 'stock.status', 'stock.onHand', 'stock.daysLeft', 'stock.suggested'].map((k) => <th key={k} scope="col" className="p-3 font-medium">{t(k)}</th>)}
            <th scope="col" className="p-3"><span className="sr-only">{t('stock.actions')}</span></th>
          </tr>
        </thead>
        <tbody className="block divide-y divide-line md:table-row-group">
          {rows.map((r) => {
            const look = looks[r.status]; const Icon = look.icon; const gone = expired(r.itemId)
            return (
              <tr key={r.itemId} className="grid grid-cols-2 gap-3 p-4 md:table-row md:p-0">
                <th scope="row" className="col-span-2 break-words text-left align-top font-medium md:p-3">
                  {r.name}
                  {r.expiringQuantity > 0 && (
                    <span className="mt-1 flex items-start gap-1 text-xs font-normal text-warning">
                      <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                      <span>{t('stock.expiring', { value: `${n(r.expiringQuantity)} ${r.unit}` })} · {t('stock.nearest', { date: formatDate(r.nearestExpiry, i18n.language) })}</span>
                    </span>)}
                  {gone > 0 && <span className="mt-1 flex items-center gap-1 text-xs font-normal text-danger"><XCircle size={14} />{t('inventory.expired')}: {n(gone)} {r.unit}</span>}
                </th>
                <td className="col-span-2 align-top md:p-3"><Badge tone={look.tone}><span className="inline-flex items-center gap-1 whitespace-nowrap"><Icon size={14} />{t(`stock.statuses.${r.status}`)}</span></Badge></td>
                <td className="align-top tabular-nums md:p-3">
                  {label('stock.onHand')}{n(r.onHand)} {r.unit}
                  <span className="block text-xs text-muted">{t('stock.min', { value: n(r.minQuantity) })}</span>
                </td>
                <td className="align-top tabular-nums md:p-3">
                  {label('stock.daysLeft')}
                  {r.daysLeft === null || r.dailyUse === null
                    ? <><span className="text-muted">{t('stock.noData')}</span><span className="block max-w-40 text-xs text-muted">{t('stock.noDataHint')}</span></>
                    : <>
                        <span className="flex flex-wrap items-center gap-2">
                          <span aria-hidden className="h-2 w-16 shrink-0 overflow-hidden rounded-full bg-surface-2">
                            <span className={cn('block h-full rounded-full', look.bar)} style={{ width: `${Math.min(r.daysLeft / BAR_DAYS, 1) * 100}%` }} />
                          </span>
                          <span className="whitespace-nowrap text-base font-semibold">{t('stock.days', { value: n(r.daysLeft) })}</span>
                        </span>
                        <span className="block text-xs text-muted">{t('stock.use', { value: `${n(r.dailyUse)} ${r.unit}` })}</span>
                      </>}
                </td>
                <td className="col-span-2 align-top tabular-nums md:p-3">
                  {label('stock.suggested')}
                  <span className="text-base font-semibold">{r.suggestedOrder === null ? <span className="font-normal text-muted">—</span> : `${n(r.suggestedOrder)} ${r.unit}`}</span>
                  <details className="text-xs text-muted">
                    <summary className="flex min-h-11 cursor-pointer items-center text-brand md:min-h-8">{t('stock.why.open')}</summary>
                    <ul className="max-w-64 space-y-1 pb-1">
                      <li>{t('stock.usedWindow', { value: `${n(r.usedLast90Days)} ${r.unit}` })}</li>
                      {r.dailyUse === null || r.daysLeft === null
                        ? <li>{t('stock.noDataHint')}</li>
                        : <li>{t('stock.why.days', { onHand: `${n(r.onHand)} ${r.unit}`, use: `${n(r.dailyUse)} ${r.unit}`, days: n(r.daysLeft) })}</li>}
                      {r.suggestedOrder !== null && <li>{t('stock.why.order', { min: `${n(r.minQuantity)} ${r.unit}`, onHand: `${n(r.onHand)} ${r.unit}`, value: `${n(r.suggestedOrder)} ${r.unit}` })}</li>}
                    </ul>
                  </details>
                </td>
                <td className="col-span-2 align-top md:p-3">{actions(r)}</td>
              </tr>)
          })}
        </tbody>
      </table>
    </Card>
  )
}
