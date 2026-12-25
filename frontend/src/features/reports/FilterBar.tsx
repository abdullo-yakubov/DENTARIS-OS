import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from '@/components/icons'
import { Button, Card, Field, Input, Select } from '@/components/ui/primitives'
import { useClinic } from '@/features/schedule/queries'
import { FILTER_PARAMS, QUICK_PERIODS, loadPresets, quickRange, storePresets, todayIn, type Preset } from './filters'
import type { ReportData, ReportFilter } from './types'

/** Filters live in the URL, so a report view can be bookmarked or shared. Mount with `key={report}`. */
export function FilterBar({ report, filters, params, data, onChange }: {
  report: string
  filters: ReportFilter[]
  params: URLSearchParams
  data: ReportData | undefined
  onChange: (values: Record<string, string>) => void
}) {
  const { t } = useTranslation()
  const { timeZone } = useClinic()
  const [presets, setPresets] = useState<Preset[]>(() => loadPresets(report))
  const [name, setName] = useState('')
  if (filters.length === 0) return null

  const names = filters.flatMap((f) => FILTER_PARAMS[f])
  const current = () => new URLSearchParams(names.flatMap((n) => {
    const v = params.get(n)
    return v ? [[n, v]] : []
  }))
  const update = (next: Preset[]) => { setPresets(next); storePresets(report, next) }
  const save = () => {
    const label = name.trim()
    if (!label) return
    update([{ name: label, query: current().toString() }, ...presets.filter((p) => p.name !== label)])
    setName('')
  }
  const apply = (preset: Preset) => {
    const stored = new URLSearchParams(preset.query)
    onChange(Object.fromEntries(names.map((n) => [n, stored.get(n) ?? ''])))
  }

  return (
    <Card className="space-y-3 p-4 print:hidden">
      {filters.includes('period') && (
        <div role="group" aria-label={t('reports.quickPeriods')} className="flex flex-wrap gap-2">
          {QUICK_PERIODS.map((p) => (
            <Button key={p} type="button" variant="secondary" className="h-11" onClick={() => onChange(quickRange(p, todayIn(timeZone)))}>
              {t(`reports.quick.${p}`)}
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3">
        {filters.includes('period') && (
          <>
            <Field label={t('reports.from')}>
              {(a) => <Input {...a} type="date" className="h-11" value={params.get('from') ?? data?.from ?? ''} onChange={(e) => onChange({ from: e.target.value })} />}
            </Field>
            <Field label={t('reports.to')}>
              {(a) => <Input {...a} type="date" className="h-11" value={params.get('to') ?? data?.to ?? ''} onChange={(e) => onChange({ to: e.target.value })} />}
            </Field>
          </>
        )}
        {filters.includes('asOf') && (
          <Field label={t('reports.asOf')}>
            {(a) => <Input {...a} type="date" className="h-11" value={params.get('asOf') ?? data?.asOf ?? ''} onChange={(e) => onChange({ asOf: e.target.value })} />}
          </Field>
        )}
        {filters.includes('groupBy') && (
          <Field label={t('reports.groupBy')}>
            {(a) => (
              <Select {...a} className="h-11" value={params.get('groupBy') ?? 'day'} onChange={(e) => onChange({ groupBy: e.target.value })}>
                {['day', 'week', 'month'].map((g) => <option key={g} value={g}>{t(`reports.group.${g}`)}</option>)}
              </Select>
            )}
          </Field>
        )}
        {filters.includes('months') && (
          <Field label={t('reports.notSeen')}>
            {(a) => (
              <Select {...a} className="h-11" value={params.get('months') ?? '6'} onChange={(e) => onChange({ months: e.target.value })}>
                {[3, 6, 9, 12, 18, 24].map((m) => <option key={m} value={m}>{t('reports.monthsOption', { count: m })}</option>)}
              </Select>
            )}
          </Field>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label={t('reports.presetName')} placeholder={t('reports.presetName')} maxLength={40} className="h-11 w-56"
          value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="button" variant="ghost" className="h-11" disabled={!name.trim()} onClick={save}>{t('reports.savePreset')}</Button>
        {presets.map((p) => (
          <span key={p.name} className="inline-flex items-center rounded-lg border border-line bg-surface">
            <button type="button" className="min-h-11 px-3 text-sm" onClick={() => apply(p)}>{p.name}</button>
            <button type="button" className="grid min-h-11 w-11 place-items-center text-muted hover:text-danger"
              aria-label={t('reports.deletePreset', { name: p.name })} onClick={() => update(presets.filter((x) => x.name !== p.name))}>
              <X size={14} aria-hidden />
            </button>
          </span>
        ))}
      </div>
    </Card>
  )
}
