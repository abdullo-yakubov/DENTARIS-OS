import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FilePlus2 } from '@/components/icons'
import { Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { post, put } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { emptyToNull } from '@/lib/utils'
import { chartUrl, dayText, latestPerSeries, numberOrNull, RecordBar, today, Unvalidated, useChartList, useChartMutation, useDirty, useReport, type ChartProps } from './common'
import { OrthoProgress } from './OrthoProgress'
import type { OrthoRecord } from './types'

const ANGLE = ['I', 'II_1', 'II_2', 'III']

export function OrthoTab(props: ChartProps) {
  const { patientId, writable, guard } = props
  const { t, i18n } = useTranslation()
  const list = useChartList<OrthoRecord>(patientId, 'ortho')
  const [picked, setPicked] = useState<string | null>(null)

  if (list.isError) return <Card className="mt-4"><ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} /></Card>
  if (list.isPending) return <Skeleton className="mt-4 h-72 w-full" />

  const records = latestPerSeries(list.data)
  const selected = picked ?? records[0]?.meta.id ?? null
  const record = list.data.find((r) => r.meta.id === selected)
  const choose = (id: string) => {
    if (guard.confirmDiscard()) setPicked(id)
  }

  return (
    <Card className="mt-4 p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{t('specialty.ortho.title')}</h2>
        <div className="flex flex-wrap gap-2">
          {records.length > 1 && (
            <Select aria-label={t('specialty.ortho.records')} className="h-11 w-auto" value={record?.meta.seriesId ?? ''}
              onChange={(e) => { const next = records.find((r) => r.meta.seriesId === e.target.value); if (next) choose(next.meta.id) }}>
              {records.map((r, i) => (
                <option key={r.meta.seriesId} value={r.meta.seriesId}>
                  {r.data.startDate ? dayText(r.data.startDate, i18n.language) : t('specialty.ortho.recordN', { n: records.length - i })}
                </option>
              ))}
            </Select>
          )}
          {writable && <Button className="h-11" onClick={() => choose('new')}><FilePlus2 aria-hidden className="h-4 w-4" />{t('specialty.ortho.new')}</Button>}
        </div>
      </div>
      <Unvalidated />
      {selected === 'new' ? (
        <OrthoEditor key="new" {...props} onSelect={setPicked} onCancel={() => choose(records[0]?.meta.id ?? '')} />
      ) : record ? (
        <OrthoView key={`${record.meta.id}-${record.meta.version}`} {...props} record={record}
          versions={list.data.filter((r) => r.meta.seriesId === record.meta.seriesId)} onSelect={choose} onSaved={setPicked} />
      ) : (
        <EmptyState title={t('specialty.ortho.empty')} hint={t('specialty.ortho.emptyHint')} />
      )}
    </Card>
  )
}

function OrthoView({ record, versions, onSelect, onSaved, ...props }: ChartProps & {
  record: OrthoRecord
  versions: OrthoRecord[]
  onSelect: (id: string) => void
  onSaved: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const [dirty, setDirty] = useState(false)
  return (
    <>
      <RecordBar patientId={props.patientId} kind="ortho" meta={record.meta} versions={versions.map((v) => v.meta)}
        onSelect={onSelect} writable={props.writable} dirty={dirty} />
      <OrthoProgress start={record.data.startDate} end={record.data.plannedEndDate} visits={record.visits.map((v) => v.date)} />
      <OrthoEditor {...props} record={record} onSelect={onSaved} onDirty={setDirty} />
      <section className="mt-6 space-y-3">
        <h3 className="font-medium">{t('specialty.ortho.visits')}</h3>
        {record.visits.length === 0 && <p className="text-sm text-muted">{t('specialty.ortho.noVisits')}</p>}
        <ol className="space-y-2 border-l-2 border-line pl-4">
          {[...record.visits].reverse().map((v) => (
            <li key={v.id} className="text-sm">
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-semibold tabular-nums">{dayText(v.date, i18n.language)}</span>
                {v.upperWire && <span>{t('specialty.ortho.upperWire')}: {v.upperWire}</span>}
                {v.lowerWire && <span>{t('specialty.ortho.lowerWire')}: {v.lowerWire}</span>}
                <span className="ml-auto text-xs text-muted">{v.authorName}</span>
              </p>
              {v.notes && <p className="whitespace-pre-wrap text-muted">{v.notes}</p>}
            </li>
          ))}
        </ol>
        {props.writable && <VisitForm patientId={props.patientId} guardDirty={dirty} record={record} />}
      </section>
    </>
  )
}

/** Visits are appended, never edited. */
function VisitForm({ patientId, record, guardDirty }: { patientId: string; record: OrthoRecord; guardDirty: boolean }) {
  const { t } = useTranslation()
  const [date, setDate] = useState(today)
  const [upperWire, setUpper] = useState('')
  const [lowerWire, setLower] = useState('')
  const [notes, setNotes] = useState('')
  const add = useChartMutation(patientId, 'ortho', () => post<OrthoRecord>(`${chartUrl(patientId, 'ortho')}/${record.meta.id}/visits`, {
    date, upperWire: emptyToNull(upperWire), lowerWire: emptyToNull(lowerWire), notes: emptyToNull(notes),
  }), () => {
    setUpper('')
    setLower('')
    setNotes('')
  })
  const empty = !upperWire.trim() && !lowerWire.trim() && !notes.trim()

  return (
    <form className="grid gap-3 rounded-lg border border-line bg-surface-2 p-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); add.mutate(undefined) }}>
      <Field label={t('specialty.common.date')}>{(a) => <Input {...a} className="h-11" type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      <Field label={t('specialty.ortho.upperWire')}>{(a) => <Input {...a} className="h-11" maxLength={100} value={upperWire} onChange={(e) => setUpper(e.target.value)} />}</Field>
      <Field label={t('specialty.ortho.lowerWire')}>{(a) => <Input {...a} className="h-11" maxLength={100} value={lowerWire} onChange={(e) => setLower(e.target.value)} />}</Field>
      <div className="sm:col-span-3">
        <Field label={t('specialty.common.notes')}>{(a) => <Textarea {...a} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      </div>
      {/* A visit does not change the record's version, so unsaved record edits survive the refresh. */}
      <Button type="submit" className="h-11 sm:col-span-3" loading={add.isPending} disabled={empty} aria-describedby={guardDirty ? 'ortho-unsaved' : undefined}>
        {t('specialty.ortho.addVisit')}
      </Button>
      {guardDirty && <span id="ortho-unsaved" className="text-xs text-warning sm:col-span-3">{t('specialty.common.unsaved')}</span>}
    </form>
  )
}

function OrthoEditor({ patientId, writable, guard, record, onSelect, onCancel, onDirty }: ChartProps & {
  record?: OrthoRecord
  onSelect: (id: string) => void
  onCancel?: () => void
  onDirty?: (dirty: boolean) => void
}) {
  const { t } = useTranslation()
  const [initial] = useState(() => ({
    angleRight: record?.data.angleRight ?? '',
    angleLeft: record?.data.angleLeft ?? '',
    overjet: record?.data.overjet?.toString() ?? '',
    overbite: record?.data.overbite?.toString() ?? '',
    crowdingUpper: record?.data.crowdingUpper?.toString() ?? '',
    crowdingLower: record?.data.crowdingLower?.toString() ?? '',
    appliance: record?.data.appliance ?? '',
    startDate: record?.data.startDate ?? '',
    plannedEndDate: record?.data.plannedEndDate ?? '',
    notes: record?.data.notes ?? '',
  }))
  const [form, setForm] = useState(initial)
  const editable = writable && record?.meta.state !== 'Finalized'
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  useDirty(guard, dirty)
  useReport(dirty, onDirty)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const save = useChartMutation(patientId, 'ortho', () => {
    const data = {
      angleRight: emptyToNull(form.angleRight),
      angleLeft: emptyToNull(form.angleLeft),
      overjet: numberOrNull(form.overjet),
      overbite: numberOrNull(form.overbite),
      crowdingUpper: numberOrNull(form.crowdingUpper),
      crowdingLower: numberOrNull(form.crowdingLower),
      appliance: emptyToNull(form.appliance),
      startDate: emptyToNull(form.startDate),
      plannedEndDate: emptyToNull(form.plannedEndDate),
      notes: emptyToNull(form.notes),
    }
    const url = chartUrl(patientId, 'ortho')
    return record ? put<OrthoRecord>(`${url}/${record.meta.id}`, { data, version: record.meta.version }) : post<OrthoRecord>(url, data)
  }, (saved) => onSelect(saved.meta.id))

  const angle = (key: 'angleRight' | 'angleLeft', label: string) => (
    <Field label={label}>
      {(a) => (
        <Select {...a} value={form[key]} onChange={set(key)}>
          <option value="">—</option>
          {ANGLE.map((v) => <option key={v} value={v}>{t(`specialty.ortho.angleClasses.${v}`)}</option>)}
        </Select>
      )}
    </Field>
  )
  const measure = (key: 'overjet' | 'overbite' | 'crowdingUpper' | 'crowdingLower', min: number, max: number) => (
    <Field label={t(`specialty.ortho.${key}`)}>
      {(a) => <Input {...a} type="number" inputMode="decimal" min={min} max={max} step={0.5} value={form[key]} onChange={set(key)} />}
    </Field>
  )

  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(undefined) }}>
      <fieldset disabled={!editable} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {angle('angleRight', t('specialty.ortho.angleRight'))}
        {angle('angleLeft', t('specialty.ortho.angleLeft'))}
        {measure('overjet', -20, 20)}
        {measure('overbite', -15, 15)}
        {measure('crowdingUpper', -30, 30)}
        {measure('crowdingLower', -30, 30)}
        <Field label={t('specialty.ortho.startDate')}>{(a) => <Input {...a} type="date" value={form.startDate} onChange={set('startDate')} />}</Field>
        <Field label={t('specialty.ortho.plannedEndDate')}>{(a) => <Input {...a} type="date" min={form.startDate || undefined} value={form.plannedEndDate} onChange={set('plannedEndDate')} />}</Field>
        <div className="sm:col-span-2">
          <Field label={t('specialty.ortho.appliance')}>{(a) => <Input {...a} maxLength={200} value={form.appliance} onChange={set('appliance')} />}</Field>
        </div>
        <div className="sm:col-span-2">
          <Field label={t('specialty.common.notes')}>{(a) => <Textarea {...a} maxLength={2000} value={form.notes} onChange={set('notes')} />}</Field>
        </div>
      </fieldset>
      <p className="mt-1 text-xs text-muted">{t('specialty.ortho.crowdingHint')}</p>
      {editable && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
          {dirty && <span role="status" className="text-sm text-warning">{t('specialty.common.unsaved')}</span>}
          {onCancel && <Button type="button" variant="secondary" className="h-11" onClick={onCancel}>{t('specialty.common.cancel')}</Button>}
          <Button type="submit" className="h-11" loading={save.isPending} disabled={!!record && !dirty}>{t('specialty.common.save')}</Button>
        </div>
      )}
    </form>
  )
}
