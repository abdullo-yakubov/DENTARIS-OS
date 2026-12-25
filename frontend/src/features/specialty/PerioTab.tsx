import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FilePlus2, Printer } from '@/components/icons'
import { Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { get, post, put } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { emptyToNull } from '@/lib/utils'
import { chartKey, chartUrl, dayText, latestPerSeries, RecordBar, today, Unvalidated, useChartList, useChartMutation, useDirty, useReport, type ChartProps } from './common'
import { PerioChart } from './PerioChart'
import { emptyTooth, toChart, toPayload, totals, type Chart } from './perioMath'
import type { PerioExam, PerioSummary, PerioTooth, PerioTotals } from './types'

export function PerioTab(props: ChartProps) {
  const { patientId, writable, guard } = props
  const { t, i18n } = useTranslation()
  const list = useChartList<PerioSummary>(patientId, 'perio')
  const [picked, setPicked] = useState<string | null>(null)
  const [template, setTemplate] = useState<PerioTooth[]>([])
  const selected = picked ?? list.data?.[0]?.meta.id ?? null
  const isNew = selected === 'new'
  const detail = useQuery({
    queryKey: [...chartKey(patientId, 'perio'), selected],
    queryFn: () => get<PerioExam>(`${chartUrl(patientId, 'perio')}/${selected}`),
    enabled: !!selected && !isNew,
    refetchOnWindowFocus: false,
  })
  const exams = latestPerSeries(list.data ?? [])
  const summary = list.data?.find((e) => e.meta.id === selected)

  const choose = (id: string) => {
    if (guard.confirmDiscard()) setPicked(id)
  }
  const startNew = () => {
    if (!guard.confirmDiscard()) return
    // Missing teeth and implants rarely change between exams, so they carry over; measurements never do.
    setTemplate((detail.data?.teeth ?? [])
      .filter((tooth) => tooth.missing || tooth.implant)
      .map((tooth) => ({ ...emptyTooth(tooth.tooth), missing: tooth.missing, implant: tooth.implant })))
    setPicked('new')
  }

  if (list.isError) return <Card className="mt-4"><ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} /></Card>
  if (list.isPending) return <Skeleton className="mt-4 h-96 w-full" />

  return (
    <Card className="perio-print mt-4 p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          {t('specialty.perio.title')}
          {detail.data && !isNew && <span className="ml-2 font-normal text-muted">{dayText(detail.data.examDate, i18n.language)}</span>}
        </h2>
        <div className="flex flex-wrap gap-2 print:hidden">
          {exams.length > 0 && (
            <Select aria-label={t('specialty.perio.exam')} className="h-11 w-auto" value={isNew ? 'new' : (summary?.meta.seriesId ?? '')}
              onChange={(e) => { const next = exams.find((x) => x.meta.seriesId === e.target.value); if (next) choose(next.meta.id) }}>
              {isNew && <option value="new">{t('specialty.perio.newExam')}</option>}
              {exams.map((e) => (
                <option key={e.meta.seriesId} value={e.meta.seriesId}>{dayText(e.examDate, i18n.language)} · {t(`specialty.common.state.${e.meta.state}`)}</option>
              ))}
            </Select>
          )}
          {!isNew && detail.data && (
            <Button variant="secondary" className="h-11" onClick={() => window.print()}><Printer aria-hidden className="h-4 w-4" />{t('specialty.common.print')}</Button>
          )}
          {writable && !isNew && exams.length > 0 && (
            <Button className="h-11" onClick={startNew}><FilePlus2 aria-hidden className="h-4 w-4" />{t('specialty.perio.newExam')}</Button>
          )}
        </div>
      </div>
      <Unvalidated />

      {isNew ? (
        <PerioEditor key="new" {...props} template={template} onSelect={setPicked}
          onCancel={() => choose(list.data[0]?.meta.id ?? '')} />
      ) : !selected ? (
        <EmptyState title={t('specialty.perio.empty')} hint={t('specialty.perio.emptyHint')}
          action={writable ? <Button className="h-11" onClick={startNew}>{t('specialty.perio.newExam')}</Button> : undefined} />
      ) : detail.isError ? (
        <ErrorState message={errorMessage(detail.error, t)} onRetry={() => void detail.refetch()} />
      ) : !detail.data ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <ExamView {...props} exam={detail.data} versions={list.data} onSelect={choose} onSaved={setPicked} />
      )}
    </Card>
  )
}

/** The record bar needs to know about unsaved edits, so it lives next to the editor state. */
function ExamView({ exam, versions, onSaved, ...props }: ChartProps & {
  exam: PerioExam
  versions: PerioSummary[]
  onSelect: (id: string) => void
  onSaved: (id: string) => void
}) {
  const [dirty, setDirty] = useState(false)
  return (
    <>
      <RecordBar patientId={props.patientId} kind="perio" meta={exam.meta} writable={props.writable} dirty={dirty}
        versions={versions.map((v) => v.meta).filter((m) => m.seriesId === exam.meta.seriesId)} onSelect={props.onSelect} />
      <PerioEditor key={`${exam.meta.id}-${exam.meta.version}`} patientId={props.patientId} guard={props.guard}
        writable={props.writable} exam={exam} onSelect={onSaved} onDirty={setDirty} />
    </>
  )
}

function PerioEditor({ patientId, writable, guard, exam, template, onSelect, onCancel, onDirty }: ChartProps & {
  exam?: PerioExam
  template?: PerioTooth[]
  onSelect: (id: string) => void
  onCancel?: () => void
  onDirty?: (dirty: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  const [initial] = useState(() => ({
    examDate: exam?.examDate ?? today(),
    notes: exam?.notes ?? '',
    chart: toChart(exam?.teeth ?? template ?? []),
  }))
  const [examDate, setExamDate] = useState(initial.examDate)
  const [notes, setNotes] = useState(initial.notes)
  const [chart, setChart] = useState<Chart>(initial.chart)
  const editable = writable && exam?.meta.state !== 'Finalized'
  const teeth = useMemo(() => toPayload(chart), [chart])
  const dirty = examDate !== initial.examDate || notes !== initial.notes || JSON.stringify(teeth) !== JSON.stringify(toPayload(initial.chart))
  useDirty(guard, dirty)
  useReport(dirty, onDirty)

  const save = useChartMutation(patientId, 'perio', () => {
    const data = { examDate, notes: emptyToNull(notes), teeth }
    const url = chartUrl(patientId, 'perio')
    return exam ? put<PerioExam>(`${url}/${exam.meta.id}`, { data, version: exam.meta.version }) : post<PerioExam>(url, data)
  }, (saved) => onSelect(saved.meta.id))

  const comparison = exam?.comparison ?? null
  const changes = useMemo(
    () => (comparison && !dirty ? new Map(comparison.changes.map((c) => [`${c.tooth}-${c.site}`, c.delta])) : null),
    [comparison, dirty])
  const current = exam && !dirty ? exam.totals : totals(teeth)

  return (
    <div>
      <Totals current={current} previous={comparison?.previousTotals ?? null} />
      {comparison && (
        <p className="mb-3 text-sm">
          {t('specialty.perio.comparedWith', { date: dayText(comparison.previousExamDate, i18n.language), sites: comparison.comparedSites })}{' '}
          {dirty ? <span className="text-muted">{t('specialty.perio.compareAfterSave')}</span> : (
            <>
              <span className="font-medium text-success">▼ {t('specialty.perio.improved', { n: comparison.improvedSites })}</span>{' · '}
              <span className="font-medium text-danger">▲ {t('specialty.perio.worsened', { n: comparison.worsenedSites })}</span>
            </>
          )}
        </p>
      )}
      <PerioChart chart={chart} editable={editable} changes={changes}
        onTooth={(n, update) => setChart((c) => ({ ...c, [n]: update(c[n]!) }))} />

      <div className="mt-4 grid gap-3 sm:grid-cols-[12rem_1fr]">
        <Field label={t('specialty.perio.date')}>
          {(a) => <Input {...a} type="date" max={today()} value={examDate} disabled={!editable} onChange={(e) => setExamDate(e.target.value)} />}
        </Field>
        <Field label={t('specialty.common.notes')}>
          {(a) => <Textarea {...a} maxLength={2000} value={notes} disabled={!editable} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
      </div>
      {editable && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-3 print:hidden">
          {dirty && <span role="status" className="text-sm text-warning">{t('specialty.common.unsaved')}</span>}
          {onCancel && <Button variant="secondary" className="h-11" onClick={onCancel}>{t('specialty.common.cancel')}</Button>}
          <Button className="h-11" loading={save.isPending} disabled={!examDate || (!!exam && !dirty)} onClick={() => save.mutate(undefined)}>
            {t('specialty.common.save')}
          </Button>
        </div>
      )}
    </div>
  )
}

const TOTALS = [
  ['bleedingPercent', '%'], ['plaquePercent', '%'], ['meanDepth', 'mm'], ['meanAttachmentLevel', 'mm'],
  ['sitesDepth4', ''], ['sitesDepth6', ''], ['suppurationSites', ''], ['sitesProbed', ''],
] as const

function Totals({ current, previous }: { current: PerioTotals; previous: PerioTotals | null }) {
  const { t } = useTranslation()
  const f = useFormat()
  const show = (value: number | null, unit: string) =>
    value === null ? '—' : `${f.number(value)}${unit === 'mm' ? ` ${t('specialty.common.mm')}` : unit}`
  return (
    <dl aria-live="polite" className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
      {TOTALS.map(([key, unit]) => (
        <div key={key} className="rounded-lg border border-line bg-surface px-3 py-2">
          <dt className="text-[0.6875rem] leading-tight text-muted">{t(`specialty.perio.totals.${key}`)}</dt>
          <dd className="text-lg font-semibold tabular-nums">{show(current[key], unit)}</dd>
          {previous && <dd className="text-[0.6875rem] text-muted">{t('specialty.perio.before', { value: show(previous[key], unit) })}</dd>}
        </div>
      ))}
    </dl>
  )
}
