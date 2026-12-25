import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FilePlus2, Plus, Trash2 } from '@/components/icons'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { post, put } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { cn, emptyToNull } from '@/lib/utils'
import { Chips, chartUrl, latestPerSeries, numberOrNull, RecordBar, today, Unvalidated, useChartList, useChartMutation, useDirty, useReport, type ChartProps } from './common'
import { EndoDiagram } from './EndoDiagram'
import { LOWER, UPPER } from './perioMath'
import type { EndoCanal, EndoRecord, EndoSession } from './types'

const PULP = ['cold_normal', 'cold_increased', 'cold_lingering', 'cold_none', 'ept_response', 'ept_none', 'previously_treated']
const PERIAPICAL = ['no_changes', 'percussion_pain', 'palpation_pain', 'swelling', 'sinus_tract', 'widened_pdl', 'radiolucency']
const STATUSES = ['located', 'negotiated', 'shaped', 'obturated', 'not_negotiable']
const TECHNIQUES = ['lateral', 'vertical', 'single_cone', 'carrier', 'other']
const SIZES = [6, 8, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 100, 110, 120, 130, 140]
const TAPERS = [0.02, 0.04, 0.06, 0.08, 0.1, 0.12]
const NAMES = ['MB', 'MB2', 'DB', 'P', 'ML', 'DL', 'M', 'D', 'B', 'L']
const PRIMARY = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 85, 84, 83, 82, 81, 71, 72, 73, 74, 75]
const TEETH = [...UPPER, ...LOWER, ...PRIMARY].sort((a, b) => a - b)

export function EndoTab(props: ChartProps) {
  const { patientId, writable, guard } = props
  const { t } = useTranslation()
  const list = useChartList<EndoRecord>(patientId, 'endo')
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
        <h2 className="font-semibold">{t('specialty.endo.title')}</h2>
        {writable && <Button className="h-11" onClick={() => choose('new')}><FilePlus2 aria-hidden className="h-4 w-4" />{t('specialty.endo.new')}</Button>}
      </div>
      <Unvalidated />
      {records.length > 0 && (
        <div role="group" aria-label={t('specialty.endo.records')} className="mb-3 flex flex-wrap gap-2">
          {records.map((r) => (
            <button key={r.meta.seriesId} type="button" aria-pressed={record?.meta.seriesId === r.meta.seriesId} onClick={() => choose(r.meta.id)}
              className={cn('inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm',
                record?.meta.seriesId === r.meta.seriesId ? 'border-brand bg-brand/15 text-brand' : 'border-line bg-surface hover:bg-surface-2')}>
              <span className="font-semibold tabular-nums">{r.data.tooth}</span>
              {r.data.completed && <Badge tone="success">{t('specialty.endo.completedShort')}</Badge>}
              {r.meta.state === 'Draft' && <Badge tone="warning">{t('specialty.common.state.Draft')}</Badge>}
            </button>
          ))}
        </div>
      )}
      {selected === 'new' ? (
        <EndoEditor key="new" {...props} onSelect={setPicked} onCancel={() => choose(records[0]?.meta.id ?? '')} />
      ) : record ? (
        <EndoView key={`${record.meta.id}-${record.meta.version}`} {...props} record={record}
          versions={list.data.filter((r) => r.meta.seriesId === record.meta.seriesId)} onSelect={choose} onSaved={setPicked} />
      ) : (
        <EmptyState title={t('specialty.endo.empty')} hint={t('specialty.endo.emptyHint')} />
      )}
    </Card>
  )
}

function EndoView({ record, versions, onSaved, onSelect, ...props }: ChartProps & {
  record: EndoRecord
  versions: EndoRecord[]
  onSelect: (id: string) => void
  onSaved: (id: string) => void
}) {
  const [dirty, setDirty] = useState(false)
  return (
    <>
      <RecordBar patientId={props.patientId} kind="endo" meta={record.meta} versions={versions.map((v) => v.meta)}
        onSelect={onSelect} writable={props.writable} dirty={dirty} />
      <EndoEditor {...props} record={record} onSelect={onSaved} onDirty={setDirty} />
    </>
  )
}

interface CanalForm {
  name: string
  workingLength: string
  referencePoint: string
  masterFile: string
  taper: string
  technique: string
  material: string
  status: string
}

const canalForm = (c: EndoCanal): CanalForm => ({
  name: c.name, workingLength: c.workingLength?.toString() ?? '', referencePoint: c.referencePoint ?? '',
  masterFile: c.masterFile?.toString() ?? '', taper: c.taper?.toString() ?? '', technique: c.technique ?? '',
  material: c.material ?? '', status: c.status,
})

function EndoEditor({ patientId, writable, guard, record, onSelect, onCancel, onDirty }: ChartProps & {
  record?: EndoRecord
  onSelect: (id: string) => void
  onCancel?: () => void
  onDirty?: (dirty: boolean) => void
}) {
  const { t } = useTranslation()
  const [initial] = useState(() => ({
    tooth: record?.data.tooth ?? 16,
    pulp: record?.data.pulp ?? [],
    periapical: record?.data.periapical ?? [],
    completed: record?.data.completed ?? false,
    notes: record?.data.notes ?? '',
    canals: (record?.data.canals ?? []).map(canalForm),
    sessions: (record?.data.sessions ?? []).map((s) => ({ date: s.date, medicament: s.medicament ?? '', notes: s.notes ?? '' })),
  }))
  const [form, setForm] = useState(initial)
  const editable = writable && record?.meta.state !== 'Finalized'
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  useDirty(guard, dirty)
  useReport(dirty, onDirty)

  const save = useChartMutation(patientId, 'endo', () => {
    const data = {
      tooth: form.tooth,
      pulp: form.pulp,
      periapical: form.periapical,
      completed: form.completed,
      notes: emptyToNull(form.notes),
      canals: form.canals.map((c): EndoCanal => ({
        name: c.name.trim(), workingLength: numberOrNull(c.workingLength), referencePoint: emptyToNull(c.referencePoint),
        masterFile: numberOrNull(c.masterFile), taper: numberOrNull(c.taper), technique: emptyToNull(c.technique),
        material: emptyToNull(c.material), status: c.status,
      })),
      sessions: form.sessions.map((s): EndoSession => ({ date: s.date, medicament: emptyToNull(s.medicament), notes: emptyToNull(s.notes) })),
    }
    const url = chartUrl(patientId, 'endo')
    return record ? put<EndoRecord>(`${url}/${record.meta.id}`, { data, version: record.meta.version }) : post<EndoRecord>(url, data)
  }, (saved) => onSelect(saved.meta.id))

  const toggle = (key: 'pulp' | 'periapical', value: string) =>
    setForm((f) => ({ ...f, [key]: f[key].includes(value) ? f[key].filter((v) => v !== value) : [...f[key], value] }))
  const setCanal = (index: number, patch: Partial<CanalForm>) =>
    setForm((f) => ({ ...f, canals: f.canals.map((c, i) => (i === index ? { ...c, ...patch } : c)) }))
  const setSession = (index: number, patch: Partial<(typeof form.sessions)[number]>) =>
    setForm((f) => ({ ...f, sessions: f.sessions.map((s, i) => (i === index ? { ...s, ...patch } : s)) }))
  const addCanal = () => setForm((f) => ({
    ...f,
    canals: [...f.canals, {
      name: NAMES.find((n) => !f.canals.some((c) => c.name.toUpperCase() === n)) ?? '',
      workingLength: '', referencePoint: '', masterFile: '', taper: '', technique: '', material: '', status: 'located',
    }],
  }))

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined) }}>
      <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
        <div className="space-y-3">
          <Field label={t('specialty.common.tooth')}>
            {(a) => (
              <Select {...a} className="h-11" value={form.tooth} disabled={!!record} onChange={(e) => setForm((f) => ({ ...f, tooth: Number(e.target.value) }))}>
                {TEETH.map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            )}
          </Field>
          <EndoDiagram tooth={form.tooth} canals={form.canals} />
        </div>
        <div className="space-y-4">
          <Chips label={t('specialty.endo.pulp')} disabled={!editable} selected={form.pulp} onToggle={(v) => toggle('pulp', v)}
            options={PULP.map((v) => ({ value: v, label: t(`specialty.endo.pulpCodes.${v}`) }))} />
          <Chips label={t('specialty.endo.periapical')} disabled={!editable} selected={form.periapical} onToggle={(v) => toggle('periapical', v)}
            options={PERIAPICAL.map((v) => ({ value: v, label: t(`specialty.endo.periapicalCodes.${v}`) }))} />
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={form.completed} disabled={!editable}
              onChange={(e) => setForm((f) => ({ ...f, completed: e.target.checked }))} />
            {t('specialty.endo.completed')}
          </label>
          <Field label={t('specialty.common.notes')}>
            {(a) => <Textarea {...a} maxLength={2000} disabled={!editable} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />}
          </Field>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-medium">{t('specialty.endo.canals')}</h3>
          {editable && form.canals.length < 8 && (
            <Button type="button" variant="secondary" className="h-11" onClick={addCanal}><Plus aria-hidden className="h-4 w-4" />{t('specialty.endo.addCanal')}</Button>
          )}
        </div>
        <datalist id="specialty-canal-names">{NAMES.map((n) => <option key={n} value={n} />)}</datalist>
        {form.canals.length === 0 && <p className="text-sm text-muted">{t('specialty.endo.noCanals')}</p>}
        {form.canals.map((c, i) => (
          <fieldset key={i} disabled={!editable} className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-2 lg:grid-cols-4">
            <legend className="px-1 text-sm font-semibold">{c.name || t('specialty.endo.canalN', { n: i + 1 })}</legend>
            <Field label={t('specialty.endo.name')}>{(a) => <Input {...a} list="specialty-canal-names" required maxLength={20} value={c.name} onChange={(e) => setCanal(i, { name: e.target.value })} />}</Field>
            <Field label={t('specialty.endo.workingLength')}>{(a) => <Input {...a} type="number" inputMode="decimal" min={1} max={40} step={0.5} value={c.workingLength} onChange={(e) => setCanal(i, { workingLength: e.target.value })} />}</Field>
            <Field label={t('specialty.endo.referencePoint')}>{(a) => <Input {...a} maxLength={100} value={c.referencePoint} onChange={(e) => setCanal(i, { referencePoint: e.target.value })} />}</Field>
            <Field label={t('specialty.endo.masterFile')}>
              {(a) => (
                <Select {...a} value={c.masterFile} onChange={(e) => setCanal(i, { masterFile: e.target.value })}>
                  <option value="">—</option>
                  {SIZES.map((v) => <option key={v} value={v}>ISO {v}</option>)}
                </Select>
              )}
            </Field>
            <Field label={t('specialty.endo.taper')}>
              {(a) => (
                <Select {...a} value={c.taper} onChange={(e) => setCanal(i, { taper: e.target.value })}>
                  <option value="">—</option>
                  {[...new Set([...TAPERS.map(String), ...(c.taper ? [c.taper] : [])])].map((v) => <option key={v} value={v}>{v}</option>)}
                </Select>
              )}
            </Field>
            <Field label={t('specialty.endo.technique')}>
              {(a) => (
                <Select {...a} value={c.technique} onChange={(e) => setCanal(i, { technique: e.target.value })}>
                  <option value="">—</option>
                  {TECHNIQUES.map((v) => <option key={v} value={v}>{t(`specialty.endo.techniques.${v}`)}</option>)}
                </Select>
              )}
            </Field>
            <Field label={t('specialty.endo.material')}>{(a) => <Input {...a} maxLength={200} value={c.material} onChange={(e) => setCanal(i, { material: e.target.value })} />}</Field>
            <Field label={t('specialty.endo.status')}>
              {(a) => (
                <Select {...a} value={c.status} onChange={(e) => setCanal(i, { status: e.target.value })}>
                  {STATUSES.map((v) => <option key={v} value={v}>{t(`specialty.endo.statuses.${v}`)}</option>)}
                </Select>
              )}
            </Field>
            {editable && (
              <Button type="button" variant="ghost" className="h-11 justify-self-start text-danger"
                onClick={() => setForm((f) => ({ ...f, canals: f.canals.filter((_, j) => j !== i) }))}>
                <Trash2 aria-hidden className="h-4 w-4" />{t('specialty.common.remove')}
              </Button>
            )}
          </fieldset>
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-medium">{t('specialty.endo.sessions')}</h3>
          {editable && form.sessions.length < 30 && (
            <Button type="button" variant="secondary" className="h-11"
              onClick={() => setForm((f) => ({ ...f, sessions: [...f.sessions, { date: today(), medicament: '', notes: '' }] }))}>
              <Plus aria-hidden className="h-4 w-4" />{t('specialty.endo.addSession')}
            </Button>
          )}
        </div>
        {form.sessions.length === 0 && <p className="text-sm text-muted">{t('specialty.endo.noSessions')}</p>}
        {form.sessions.map((s, i) => (
          <fieldset key={i} disabled={!editable} className="grid items-end gap-3 rounded-lg border border-line p-3 sm:grid-cols-[11rem_1fr_2fr_auto]">
            <legend className="px-1 text-sm font-semibold">{t('specialty.endo.sessionN', { n: i + 1 })}</legend>
            <Field label={t('specialty.common.date')}>{(a) => <Input {...a} type="date" required value={s.date} onChange={(e) => setSession(i, { date: e.target.value })} />}</Field>
            <Field label={t('specialty.endo.medicament')}>{(a) => <Input {...a} maxLength={200} value={s.medicament} onChange={(e) => setSession(i, { medicament: e.target.value })} />}</Field>
            <Field label={t('specialty.common.notes')}>{(a) => <Input {...a} maxLength={1000} value={s.notes} onChange={(e) => setSession(i, { notes: e.target.value })} />}</Field>
            {editable && (
              <Button type="button" variant="ghost" className="h-11 w-11 px-0 text-danger" aria-label={t('specialty.common.remove')}
                onClick={() => setForm((f) => ({ ...f, sessions: f.sessions.filter((_, j) => j !== i) }))}>
                <Trash2 aria-hidden className="h-4 w-4" />
              </Button>
            )}
          </fieldset>
        ))}
      </section>

      {editable && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {dirty && <span role="status" className="text-sm text-warning">{t('specialty.common.unsaved')}</span>}
          {onCancel && <Button type="button" variant="secondary" className="h-11" onClick={onCancel}>{t('specialty.common.cancel')}</Button>}
          <Button type="submit" className="h-11" loading={save.isPending} disabled={!!record && !dirty}>{t('specialty.common.save')}</Button>
        </div>
      )}
    </form>
  )
}
