import { useTranslation } from 'react-i18next'
import { memo, useCallback, useMemo } from 'react'
import { Bar3D } from '@/components/charts3d/Bar3D'
import { Donut3D } from '@/components/charts3d/Donut3D'
import { shortMonth } from '@/components/clock/format'
import { Card } from '@/components/ui/primitives'
import type { Analytics } from '@/lib/types'
import { intlLocale } from '@/lib/format'

const STATUS_COLOR: Record<string, string> = {
  Scheduled: '#6aa6f5', Confirmed: '#2f80ed', Arrived: '#f5b94e', InProgress: '#14b8a6', Completed: '#0f9d6e', Cancelled: '#e5604f', NoShow: '#9aa7b8',
}

function Analytics3D({ data }: { data: Analytics }) {
  const { t, i18n } = useTranslation()
  const money = useCallback((n: number) => `${n.toLocaleString(intlLocale(i18n.language), { maximumFractionDigits: 0 })} ${data.currency}`, [i18n.language, data.currency])
  const labels = useMemo(() => data.revenue.map((r) => shortMonth({ year: Number(r.month.slice(0, 4)), month: Number(r.month.slice(5, 7)), day: 1 }, i18n.language)), [data.revenue, i18n.language])
  const series = useMemo(() => [
    { name: t('dashboard.billed'), color: '#2f80ed', values: data.revenue.map((r) => r.billed) },
    { name: t('dashboard.collected'), color: '#14b8a6', values: data.revenue.map((r) => r.collected) },
  ], [data.revenue, t])
  const slices = useMemo(() => data.appointmentsByStatus.map((s) => ({ label: t(`schedule.status.${s.status}`), value: s.count, color: STATUS_COLOR[s.status] ?? '#9aa7b8' })), [data.appointmentsByStatus, t])
  const maxLoad = Math.max(1, ...data.dentistLoad.map((d) => d.completed + d.scheduled + d.cancelled))

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <Card className="min-w-0 p-5 lg:col-span-3">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3"><h2 className="font-semibold">{t('dashboard.revenue')}</h2><span className="text-xs text-muted">{t('dashboard.drag')}</span></div>
        <Bar3D labels={labels} series={series} ariaLabel={t('dashboard.revenue')} format={money} />
      </Card>
      <Card className="min-w-0 p-5 lg:col-span-2">
        <h2 className="mb-1 font-semibold">{t('dashboard.statusMix')}</h2>
        <Donut3D slices={slices} ariaLabel={t('dashboard.statusMix')} center={t('dashboard.appts')} />
      </Card>
      <Card className="min-w-0 p-5 lg:col-span-5">
        <h2 className="mb-3 font-semibold">{t('dashboard.doctorLoad')}</h2>
        <ul className="space-y-3">
          {data.dentistLoad.map((d) => {
            const total = d.completed + d.scheduled + d.cancelled
            const seg = (n: number, c: string, l: string) => n > 0 && <div key={l} title={`${l}: ${n}`} className="h-full transition-all duration-700" style={{ width: `${(n / maxLoad) * 100}%`, background: c }} />
            return (
              <li key={d.dentistId} className="flex items-center gap-3">
                <span className="w-24 shrink-0 truncate text-sm sm:w-40">{d.name}</span>
                <div className="flex h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-2">
                  {seg(d.completed, '#0f9d6e', t('dashboard.doneShort'))}{seg(d.scheduled, '#6aa6f5', t('dashboard.scheduledShort'))}{seg(d.cancelled, '#e5604f', t('dashboard.lostShort'))}
                </div>
                <span className="w-10 text-right text-sm tabular-nums text-muted">{total}</span>
              </li>
            )
          })}
        </ul>
      </Card>
    </div>
  )
}

export default memo(Analytics3D)
