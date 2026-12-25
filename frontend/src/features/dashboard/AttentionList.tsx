import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertTriangle, BellRing, Boxes, ChevronRight, Hourglass, Phone, QueueIcon } from '@/components/icons'
import { dateKey, timeIn } from '@/components/clock/zone'
import { cn } from '@/lib/utils'
import { Badge, Button, Card, Skeleton } from '@/components/ui/primitives'
import { LONG_WAIT_MINUTES, UNCONFIRMED_HOURS, type AttentionItem } from './attention'
import { EmptyLine } from '@/features/patients/EmptyLine'

export interface AttentionFailure { name: string; retry: () => void }

const VISIBLE = 6

export function AttentionList({ items, loading, failures, allowed, timeZone, today, className }: {
  items: AttentionItem[]; loading: boolean; failures: AttentionFailure[]; allowed: boolean; timeZone: string | undefined; today: string; className?: string
}) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, VISIBLE)

  const view = (item: AttentionItem) => {
    switch (item.kind) {
      case 'longWait':
        return { icon: Hourglass, tone: 'warning' as const, badge: t('home.attention.longWait'), title: item.name, detail: t('home.minutes', { count: item.minutes }) }
      case 'unconfirmed':
        return {
          icon: BellRing, tone: 'blue' as const, badge: t('home.attention.unconfirmed'), title: item.name,
          detail: `${dateKey(item.startsAt, timeZone) === today ? t('home.today') : t('home.tomorrow')}, ${timeIn(item.startsAt, timeZone)}`,
        }
      case 'stock': {
        const detail = [
          item.daysLeft === null ? null : t('home.attention.daysLeft', { days: Math.floor(item.daysLeft) }),
          item.suggestedOrder === null ? null : t('home.attention.order', { quantity: item.suggestedOrder, unit: item.unit }),
        ].filter(Boolean).join(' · ')
        return {
          icon: item.status === 'out' ? AlertTriangle : Boxes, tone: item.status === 'out' ? 'danger' as const : 'warning' as const,
          badge: t(`home.attention.stock.${item.status}`), title: item.name, detail,
        }
      }
      case 'waitlist':
        return { icon: QueueIcon, tone: 'neutral' as const, badge: t('home.attention.waitlist'), title: t('home.attention.waitlistCount', { total: item.count }), detail: '' }
    }
  }

  return (
    <Card className={cn('min-w-0', className)}>
      <div className="p-5">
        <h2 className="font-semibold">{t('home.attention.title')}</h2>
        <p className="mt-0.5 text-xs text-muted">{t('home.attention.caption', { minutes: LONG_WAIT_MINUTES, hours: UNCONFIRMED_HOURS })}</p>
        {failures.map((f) => (
          <div key={f.name} role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
            <p className="text-sm text-danger">{t('home.attention.notChecked', { source: f.name })}</p>
            <Button variant="secondary" className="h-11" onClick={f.retry}>{t('common.retry')}</Button>
          </div>
        ))}
        {!allowed ? <div className="mt-3"><EmptyLine text={t('home.noAccess')} hint={t('home.noAccessHint')} /></div>
          : items.length === 0 ? (
            loading ? <Skeleton className="mt-3 h-32" />
              : failures.length === 0 ? <div className="mt-3"><EmptyLine text={t('home.attention.clear')} hint={t('home.attention.clearHint')} /></div> : null
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {shown.map((item) => {
                const v = view(item)
                const Icon = v.icon
                return (
                  <li key={item.key} className="flex items-center gap-2">
                    <Link to={item.to} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg py-2 hover:bg-surface-2">
                      <Icon size={18} className="shrink-0 text-muted" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{v.title}</span>
                        {v.detail && <span className="block truncate text-xs text-muted">{v.detail}</span>}
                        <span className="mt-1 block sm:hidden"><Badge tone={v.tone}>{v.badge}</Badge></span>
                      </span>
                      <span className="hidden shrink-0 sm:block"><Badge tone={v.tone}>{v.badge}</Badge></span>
                      <ChevronRight size={16} className="shrink-0 text-muted" />
                    </Link>
                    {item.kind === 'unconfirmed' && item.phone && (
                      <a href={`tel:${item.phone}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-line hover:bg-surface-2" aria-label={t('home.attention.call', { name: item.name })}>
                        <Phone size={18} />
                      </a>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        {items.length > VISIBLE && (
          <Button variant="ghost" className="mt-2 h-11" aria-expanded={all} onClick={() => setAll((x) => !x)}>
            {all ? t('home.attention.less') : t('home.attention.more', { total: items.length - VISIBLE })}
          </Button>
        )}
      </div>
    </Card>
  )
}
