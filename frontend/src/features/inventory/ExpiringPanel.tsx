import { useTranslation } from 'react-i18next'
import { ClockIcon } from '@/components/icons'
import { Button, Card } from '@/components/ui/primitives'
import { useClinic } from '@/features/schedule/queries'
import { todayKey } from '@/features/schedule/time'
import { daysUntil, expiringItems, formatDate, formatNumber, type Forecast } from './forecast'

const SHOWN = 3

/** Batches that run out of shelf life within the warning window, so they are used first. */
export function ExpiringPanel({ rows, onOpen, onShowAll }: { rows: Forecast[]; onOpen: (itemId: string) => void; onShowAll: () => void }) {
  const { t, i18n } = useTranslation()
  const { timeZone } = useClinic()
  const list = expiringItems(rows)
  if (list.length === 0) return null
  const today = todayKey(timeZone)
  const left = (date: string) => {
    const days = daysUntil(date, today)
    return days <= 0 ? t('stock.shelf.today') : t('stock.shelf.inDays', { days })
  }
  return (
    <Card className="mb-4 border-warning/40 p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-warning"><ClockIcon size={16} className="shrink-0" />{t('stock.shelf.title')}</h2>
      <ul className="mt-1 divide-y divide-line text-sm">
        {list.slice(0, SHOWN).map((r) => (
          <li key={r.itemId} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0 break-words">
              <b className="font-medium">{r.name}</b>
              <span className="block text-xs text-muted">
                {formatNumber(r.expiringQuantity, i18n.language)} {r.unit}
                {r.nearestExpiry && ` · ${formatDate(r.nearestExpiry, i18n.language)} (${left(r.nearestExpiry)})`}
              </span>
            </span>
            <Button variant="secondary" size="sm" className="min-h-11" aria-label={`${t('inventory.batches')}: ${r.name}`} onClick={() => onOpen(r.itemId)}>{t('inventory.batches')}</Button>
          </li>))}
      </ul>
      {list.length > SHOWN && <Button variant="ghost" className="mt-1 min-h-11" onClick={onShowAll}>{t('stock.shelf.all', { n: list.length })}</Button>}
    </Card>
  )
}
