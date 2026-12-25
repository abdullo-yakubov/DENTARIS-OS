import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FilePlus2 } from '@/components/icons'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { post, put } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { cn, emptyToNull } from '@/lib/utils'
import { chartUrl, dayText, latestPerSeries, numberOrNull, RecordBar, today, Unvalidated, useChartList, useChartMutation, useDirty, useReport, type ChartProps } from './common'
import { IsqSparkline } from './IsqSparkline'
import { LOWER, UPPER } from './perioMath'
import type { ImplantRecord } from './types'

const PATH = ['planned', 'placed', 'healing', 'restored']
const TEETH = [...UPPER, ...LOWER].sort((a, b) => a - b)
const ended = (stage: string) => stage === 'failed' || stage === 'removed'

export function ImplantTab(props: ChartProps) {
  const { patientId, writable, guard } = props
  const { t } = useTranslation()
  const list = useChartList<ImplantRecord>(patientId, 'implants')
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
        <h2 className="font-semibold">{t('specialty.implant.title')}</h2>
        {writable && <Button className="h-11" onClick={() => choose('new')}><FilePlus2 aria-hidden className="h-4 w-4" />{t('specialty.implant.new')}</Button>}
      </div>
      <Unvalidated />
      {records.length > 0 && (
        <div role="group" aria-label={t('specialty.implant.records')} className="mb-3 flex flex-wrap gap-2">
          {records.map((r) => (
            <button key={r.meta.seriesId} type="button" aria-pressed={record?.meta.seriesId === r.meta.seriesId} onClick={() => choose(r.meta.id)}
              className={cn('inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm',
                record?.meta.seriesId === r.meta.seriesId ? 'border-brand bg-brand/15' : 'border-line bg-surface hover:bg-surface-2')}>
              <span className="font-semibold tabular-nums">{r.data.tooth}</span>
              <StageBadge stage={r.stage} />
            </button>
          ))}
        </div>
      )}
      {selected === 'new' ? (
        <ImplantEditor key="new" {...props} onSelect={setPicked} onCancel={() => choose(records[0]?.meta.id ?? '')} />
      ) : record ? (
        <ImplantView key={`${record.meta.id}-${record.meta.version}`} {...props} record={record}
          versions={list.data.filter((r) => r.meta.seriesId === record.meta.seriesId)} onSelect={choose} onSaved={setPicked} />
      ) : (
        <EmptyState title={t('specialty.implant.empty')} hint={t('specialty.implant.emptyHint')} />
      )}
    </Card>
  )
}

function StageBadge({ stage }: { stage: string }) {
  const { t } = useTranslation()
  const tone = ended(stage) ? 'danger' : stage === 'restored' ? 'success' : stage === 'planned' ? 'neutral' : 'blue'
  return <Badge tone={tone}>{t(`specialty.implant.stages.${stage}`)}</Badge>
}

function ImplantView({ record, versions, onSelect, onSaved, ...props }: ChartProps & {
  record: ImplantRecord
  versions: ImplantRecord[]
  onSelect: (id: string) => void
  onSaved: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const [dirty, setDirty] = useState(false)
  const reached = (stage: string) => record.events.find((e) => e.stage === stage)
  const readings = record.events.filter((e) => e.isq !== null)
  return (
    <>
      <RecordBar patientId={props.patientId} kind="implants" meta={record.meta} versions={versions.map((v) => v.meta)}
        onSelect={onSelect} writable={props.writable} dirty={dirty} />

      <ol aria-label={t('specialty.implant.timeline')} className="mb-4 grid grid-cols-4 gap-1">
        {PATH.map((stage) => {
          const event = reached(stage)
          return (
            <li key={stage} aria-current={record.stage === stage ? 'step' : undefined}
              className={cn('border-t-4 pt-2 text-xs', event ? 'border-brand' : 'border-dashed border-line text-muted')}>
              <span className={cn('block', record.stage === stage && 'font-semibold')}>{event ? '✓ ' : ''}{t(`specialty.implant.stages.${stage}`)}</span>
              {event && <span className="block text-muted">{dayText(event.date, i18n.language)}</span>}
            </li>
          )
        })}
      </ol>
      {ended(record.stage) && <p role="status" className="mb-3 flex items-center gap-2 text-sm"><StageBadge stage={record.stage} /></p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="space-y-3">
          <h3 className="font-medium">{t('specialty.implant.stability')}</h3>
          {readings.length ? <IsqSparkline readings={readings.map((e) => ({ date: e.date, value: e.isq! }))} /> : <p className="text-sm text-muted">{t('specialty.implant.noReadings')}</p>}
          <h3 className="font-medium">{t('specialty.implant.history')}</h3>
          <ul className="divide-y divide-line text-sm">
            {record.events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 py-2">
                <span className="tabular-nums text-muted">{dayText(e.date, i18n.language)}</span>
                <span className="font-medium">{e.stage ? t(`specialty.implant.stages.${e.stage}`) : `ISQ ${e.isq}`}</span>
                {e.note && <span>{e.note}</span>}
                <span className="ml-auto text-xs text-muted">{e.authorName}</span>
              </li>
            ))}
          </ul>
          {props.writable && <EventForm patientId={props.patientId} record={record} />}
        </section>
        <section>
          <h3 className="mb-3 font-medium">{t('specialty.implant.details')}</h3>
          {record.placementDate && <p className="mb-3 text-sm">{t('specialty.implant.placedOn', { date: dayText(record.placementDate, i18n.language) })}</p>}
          <ImplantEditor {...props} record={record} onSelect={onSaved} onDirty={setDirty} />
        </section>
      </div>
    </>
  )
}

/** Stage changes and stability readings are appended, never edited. */
function EventForm({ patientId, record }: { patientId: string; record: ImplantRecord }) {
  const { t } = useTranslation()
  const [kind, setKind] = useState('')
  const [isq, setIsq] = useState('')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const add = useChartMutation(patientId, 'implants', () => post<ImplantRecord>(`${chartUrl(patientId, 'implants')}/${record.meta.id}/events`, {
    stage: kind === 'isq' ? null : kind,
    isq: kind === 'isq' ? numberOrNull(isq) : null,
    date,
    note: emptyToNull(note),
  }), () => {
    setKind('')
    setIsq('')
    setNote('')
  })
  if (!record.acceptsIsq && record.nextStages.length === 0) return null

  return (
    <form className="grid gap-3 rounded-lg border border-line bg-surface-2 p-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); add.mutate(undefined) }}>
      <Field label={t('specialty.implant.addEvent')}>
        {(a) => (
          <Select {...a} className="h-11" required value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">—</option>
            {record.acceptsIsq && <option value="isq">{t('specialty.implant.reading')}</option>}
            {record.nextStages.map((s) => <option key={s} value={s}>{t(`specialty.implant.stages.${s}`)}</option>)}
          </Select>
        )}
      </Field>
      <Field label={t('specialty.common.date')}>{(a) => <Input {...a} className="h-11" type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      {kind === 'isq' && (
        <Field label="ISQ">{(a) => <Input {...a} className="h-11" type="number" inputMode="numeric" min={1} max={100} step={1} required value={isq} onChange={(e) => setIsq(e.target.value)} />}</Field>
      )}
      <Field label={t('specialty.common.note')}>{(a) => <Input {...a} className="h-11" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <Button type="submit" className="h-11 sm:col-span-2" loading={add.isPending} disabled={!kind}>{t('specialty.implant.record')}</Button>
    </form>
  )
}

function ImplantEditor({ patientId, writable, guard, record, onSelect, onCancel, onDirty }: ChartProps & {
  record?: ImplantRecord
  onSelect: (id: string) => void
  onCancel?: () => void
  onDirty?: (dirty: boolean) => void
}) {
  const { t } = useTranslation()
  const [initial] = useState(() => ({
    tooth: record?.data.tooth ?? 36,
    system: record?.data.system ?? '',
    diameter: record?.data.diameter?.toString() ?? '',
    length: record?.data.length?.toString() ?? '',
    lotNumber: record?.data.lotNumber ?? '',
    insertionTorque: record?.data.insertionTorque?.toString() ?? '',
    notes: record?.data.notes ?? '',
    plannedOn: today(),
  }))
  const [form, setForm] = useState(initial)
  const editable = writable && record?.meta.state !== 'Finalized'
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  useDirty(guard, dirty)
  useReport(dirty, onDirty)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const save = useChartMutation(patientId, 'implants', () => {
    const data = {
      tooth: form.tooth,
      system: form.system.trim(),
      diameter: numberOrNull(form.diameter),
      length: numberOrNull(form.length),
      lotNumber: emptyToNull(form.lotNumber),
      insertionTorque: numberOrNull(form.insertionTorque),
      notes: emptyToNull(form.notes),
    }
    const url = chartUrl(patientId, 'implants')
    return record
      ? put<ImplantRecord>(`${url}/${record.meta.id}`, { data, version: record.meta.version })
      : post<ImplantRecord>(url, { data, plannedOn: form.plannedOn })
  }, (saved) => onSelect(saved.meta.id))

  const number = (key: 'diameter' | 'length' | 'insertionTorque', label: string, min: number, max: number, step: number) => (
    <Field label={label}>{(a) => <Input {...a} type="number" inputMode="decimal" min={min} max={max} step={step} value={form[key]} onChange={set(key)} />}</Field>
  )

  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(undefined) }}>
      <fieldset disabled={!editable} className="grid gap-3 sm:grid-cols-2">
        <Field label={t('specialty.common.tooth')}>
          {(a) => (
            <Select {...a} value={form.tooth} disabled={!!record} onChange={(e) => setForm((f) => ({ ...f, tooth: Number(e.target.value) }))}>
              {TEETH.map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          )}
        </Field>
        <Field label={t('specialty.implant.system')}>{(a) => <Input {...a} required maxLength={200} value={form.system} onChange={set('system')} />}</Field>
        {number('diameter', t('specialty.implant.diameter'), 1.5, 10, 0.1)}
        {number('length', t('specialty.implant.length'), 3, 60, 0.5)}
        <Field label={t('specialty.implant.lot')}>{(a) => <Input {...a} maxLength={100} value={form.lotNumber} onChange={set('lotNumber')} />}</Field>
        {number('insertionTorque', t('specialty.implant.torque'), 0, 100, 1)}
        {!record && (
          <Field label={t('specialty.implant.plannedOn')}>{(a) => <Input {...a} type="date" required max={today()} value={form.plannedOn} onChange={set('plannedOn')} />}</Field>
        )}
        <div className="sm:col-span-2">
          <Field label={t('specialty.common.notes')}>{(a) => <Textarea {...a} maxLength={2000} value={form.notes} onChange={set('notes')} />}</Field>
        </div>
      </fieldset>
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
