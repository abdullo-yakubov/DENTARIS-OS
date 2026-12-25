import { useMutation, useQuery } from '@tanstack/react-query'
import { Suspense, lazy } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Download, GaugeIcon, Printer, TrendIcon, Wallet } from '@/components/icons'
import { KpiCard } from '@/components/ui/kpi'
import { Button, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { downloadFile, get } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useCellText } from './cells'
import { FilterBar } from './FilterBar'
import { FILTER_PARAMS } from './filters'
import { ReportTable } from './ReportTable'
import './reports.css'
import type { CatalogItem, ReportData, ReportKpi } from './types'

const Chart = lazy(() => import('@/features/dashboard/Chart'))
const GROUPS = ['finance', 'patients', 'operations', 'clinical']

export function ReportsPage() {
  const { t, i18n } = useTranslation()
  const [params, setParams] = useSearchParams()

  // The server returns only the reports this user may open.
  const catalog = useQuery({ queryKey: ['reports', 'catalog'], queryFn: () => get<CatalogItem[]>('/api/reports') })
  const selected = catalog.data?.find((r) => r.key === params.get('report')) ?? catalog.data?.[0]

  const query = new URLSearchParams()
  for (const name of selected?.filters.flatMap((f) => FILTER_PARAMS[f]) ?? []) {
    const value = params.get(name)
    if (value) query.set(name, value)
  }
  query.set('lang', i18n.language)
  const qs = query.toString()

  const report = useQuery({
    queryKey: ['reports', selected?.key, qs],
    queryFn: () => get<ReportData>(`/api/reports/${selected?.key}?${qs}`),
    enabled: !!selected,
    // Keep the figures on screen while a filter changes, but never show one report under another's title.
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === selected?.key ? previous : undefined),
  })
  const exportXlsx = useMutation({ mutationFn: (key: string) => downloadFile(`/api/reports/${key}/xlsx?${qs}`, `report-${key}.xlsx`) })

  const change = (values: Record<string, string>) => {
    exportXlsx.reset()
    setParams((current) => {
      const next = new URLSearchParams(current)
      for (const [k, v] of Object.entries(values)) {
        if (v) next.set(k, v)
        else next.delete(k)
      }
      return next
    }, { replace: true })
  }
  const open = (key: string) => { exportXlsx.reset(); setParams({ report: key }) }

  if (catalog.isError) return <ErrorState message={errorMessage(catalog.error, t)} onRetry={() => void catalog.refetch()} />
  if (catalog.isPending) return <Skeleton className="h-64" />
  if (!selected) return <EmptyState title={t('reports.noAccessTitle')} hint={t('reports.noAccessHint')} />

  const data = report.data
  return (
    <div>
      <div className="print:hidden">
        <PageHeader title={t('reports.title')} subtitle={t('reports.subtitle')}
          actions={
            <>
              <Button variant="secondary" className="h-11" disabled={!data} onClick={() => window.print()}>
                <Printer size={16} aria-hidden />{t('reports.print')}
              </Button>
              <Button className="h-11" disabled={!data || report.isPlaceholderData} loading={exportXlsx.isPending} onClick={() => exportXlsx.mutate(selected.key)}>
                <Download size={16} aria-hidden />{t('reports.export')}
              </Button>
            </>
          } />
      </div>

      <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] print:block">
        <nav aria-label={t('reports.catalogue')} className="print:hidden">
          <Card className="space-y-4 p-3 lg:sticky lg:top-0">
            {GROUPS.filter((g) => catalog.data.some((r) => r.group === g)).map((g) => (
              <div key={g}>
                <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">{t(`reports.groups.${g}`)}</p>
                <ul>
                  {catalog.data.filter((r) => r.group === g).map((r) => (
                    <li key={r.key}>
                      <button type="button" onClick={() => open(r.key)} aria-current={r.key === selected.key ? 'page' : undefined}
                        className={cn('flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm',
                          r.key === selected.key ? 'bg-brand/15 font-medium text-brand' : 'hover:bg-surface-2')}>
                        {t(`reports.names.${r.key}`)}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Card>
        </nav>

        <div className="report-sheet min-w-0 space-y-4">
          <Heading reportKey={selected.key} data={data} />
          <FilterBar key={selected.key} report={selected.key} filters={selected.filters} params={params} data={data} onChange={change} />
          {exportXlsx.isError && <p role="alert" className="text-sm text-danger print:hidden">{errorMessage(exportXlsx.error, t)}</p>}

          {report.isError ? (
            <Card><ErrorState message={errorMessage(report.error, t)} onRetry={() => void report.refetch()} /></Card>
          ) : !data ? (
            <div role="status" aria-label={t('reports.loading')} className="space-y-4">
              <Skeleton className="h-28" /><Skeleton className="h-64" />
            </div>
          ) : (
            <div className={cn('space-y-4', report.isPlaceholderData && 'opacity-60')} aria-busy={report.isFetching}>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {data.kpis.map((k) => <Kpi key={k.key} kpi={k} />)}
              </div>
              {data.chart && data.chart.values.some((v) => v !== 0) && <ChartCard chart={data.chart} />}
              {data.tables.map((table) => <ReportTable key={`${data.key}.${table.key}`} table={table} />)}
            </div>
          )}

          <details className="card-glass rounded-card p-4 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">{t('reports.howTitle')}</summary>
            <p className="mt-2 max-w-3xl text-muted">{t(`reports.how.${selected.key}`)}</p>
            <p className="mt-2 max-w-3xl text-muted">{t('reports.howCommon')}</p>
          </details>
        </div>
      </div>
    </div>
  )
}

function Heading({ reportKey, data }: { reportKey: string; data: ReportData | undefined }) {
  const { t } = useTranslation()
  const { date, dateTime } = useFormat()
  const day = (v: string) => date(`${v}T00:00`)
  return (
    <header>
      <h2 className="text-xl font-semibold">{t(`reports.names.${reportKey}`)}</h2>
      <p className="text-sm text-muted">{t(`reports.descriptions.${reportKey}`)}</p>
      {data && (
        <p className="mt-1 text-xs text-muted">
          {data.from && data.to && `${day(data.from)} – ${day(data.to)}`}
          {data.asOf && `${t('reports.asOf')}: ${day(data.asOf)}`}
          {data.previousFrom && data.previousTo && ` · ${t('reports.comparedWith', { from: day(data.previousFrom), to: day(data.previousTo) })}`}
          {` · ${data.currency} · ${t('reports.generated', { at: dateTime(data.generatedAt) })}`}
        </p>
      )}
    </header>
  )
}

function Kpi({ kpi }: { kpi: ReportKpi }) {
  const { t } = useTranslation()
  const { number } = useFormat()
  const text = useCellText()
  const icon = kpi.type === 'money' ? Wallet : kpi.type === 'percent' ? GaugeIcon : TrendIcon
  const format = (n: number) => text(kpi.type === 'money' ? n : Math.round(n), kpi.type)
  const hint = kpi.previous === null
    ? undefined
    : kpi.changePercent === null
      ? t('reports.previousValue', { value: text(kpi.previous, kpi.type) })
      : t('reports.change', {
        change: `${kpi.changePercent > 0 ? '+' : ''}${number(kpi.changePercent)}%`,
        value: text(kpi.previous, kpi.type),
      })
  return <KpiCard icon={icon} label={kpi.label} value={kpi.value} format={format} {...(hint ? { hint } : {})} />
}

function ChartCard({ chart }: { chart: NonNullable<ReportData['chart']> }) {
  const { t } = useTranslation()
  const { number } = useFormat()
  return (
    <Card className="p-4">
      <h2 className="text-base font-semibold">{chart.title}</h2>
      <div className="print:hidden">
        <Suspense fallback={<Skeleton className="h-56" />}>
          <Chart labels={chart.labels} values={chart.values} ariaLabel={chart.title} />
        </Suspense>
      </div>
      <details className="mt-2 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center text-muted print:hidden">{t('reports.chartAsTable')}</summary>
        <div className="max-h-64 overflow-auto print:max-h-none">
          <table className="w-full">
            <caption className="sr-only">{chart.title}</caption>
            <tbody>
              {chart.labels.map((label, i) => (
                <tr key={`${label}-${i}`} className="border-b border-line/60">
                  <th scope="row" className="py-1 text-left font-normal">{label}</th>
                  <td className="py-1 text-right tabular-nums">{number(chart.values[i] ?? 0, { maximumFractionDigits: 2 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  )
}
