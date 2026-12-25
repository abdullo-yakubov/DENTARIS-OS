import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, Lock, Pencil } from '@/components/icons'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, Field, Select, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Meta } from './types'

/** Unsaved-change protection shared by the four sub-tabs. */
export interface Guard {
  setDirty: (dirty: boolean) => void
  /** True when there is nothing to lose or the user agreed to discard it. */
  confirmDiscard: () => boolean
}

export interface ChartProps {
  patientId: string
  writable: boolean
  guard: Guard
}

export type ChartKind = 'perio' | 'endo' | 'implants' | 'ortho'

export const chartKey = (patientId: string, kind: ChartKind) => ['specialty', patientId, kind] as const
export const chartUrl = (patientId: string, kind: ChartKind) => `/api/patients/${patientId}/specialty/${kind}`

export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Calendar date without a time-zone shift. */
export const dayText = (value: string, lang: string) => formatDate(`${value}T00:00:00`, lang)

export const numberOrNull = (value: string) => {
  const text = value.trim().replace(',', '.')
  if (!text) return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

/** A server write followed by a refresh of the chart it belongs to. */
export function useChartMutation<TArgs, TResult>(
  patientId: string, kind: ChartKind, run: (args: TArgs) => Promise<TResult>, done?: (result: TResult) => void,
) {
  const { t } = useTranslation()
  const toast = useToast()
  const client = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: async (result) => {
      await client.invalidateQueries({ queryKey: chartKey(patientId, kind) })
      toast.success(t('specialty.common.saved'))
      done?.(result)
    },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
}

export const Unvalidated = ({ children }: { children?: ReactNode }) => {
  const { t } = useTranslation()
  return (
    <p role="note" className="mb-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs print:border-black">
      {children ?? t('specialty.common.unvalidated')}
    </p>
  )
}

/** Toggle buttons for a small closed list of choices. */
export function Chips({ label, options, selected, onToggle, disabled }: {
  label: string
  options: { value: string; label: string }[]
  selected: string[]
  onToggle: (value: string) => void
  disabled?: boolean
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = selected.includes(o.value)
          return (
            <button key={o.value} type="button" aria-pressed={on} disabled={disabled} onClick={() => onToggle(o.value)}
              className={cn('inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-sm transition motion-reduce:transition-none disabled:cursor-default',
                on ? 'border-brand bg-brand/15 font-medium text-brand' : 'border-line bg-surface text-muted hover:bg-surface-2 disabled:opacity-60')}>
              {on && <CheckCircle2 aria-hidden className="h-4 w-4" />}
              {o.label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

/** State, authorship, version history, finalization and correction of one record. */
export function RecordBar({ patientId, kind, meta, versions, onSelect, writable, dirty }: {
  patientId: string
  kind: ChartKind
  meta: Meta
  /** All revisions of the same series. */
  versions: Meta[]
  onSelect: (id: string) => void
  writable: boolean
  dirty: boolean
}) {
  const { t, i18n } = useTranslation()
  const [asking, setAsking] = useState<'finalize' | 'correct' | null>(null)
  const [reason, setReason] = useState('')
  const url = `${chartUrl(patientId, kind)}/${meta.id}`
  const finalize = useChartMutation(patientId, kind, () => post<unknown>(`${url}/finalize`, { version: meta.version }), () => setAsking(null))
  const correct = useChartMutation(patientId, kind, () => post<{ meta: Meta }>(`${url}/correction`, { reason: reason.trim() }), (r) => {
    setAsking(null)
    setReason('')
    onSelect(r.meta.id)
  })
  const sorted = [...versions].sort((a, b) => b.revision - a.revision)
  const latest = sorted[0]?.id === meta.id
  const finalized = meta.state === 'Finalized'

  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line pb-3">
      <Badge tone={finalized ? 'success' : 'warning'}>
        {finalized ? <Lock aria-hidden className="mr-1 h-3 w-3" /> : <Pencil aria-hidden className="mr-1 h-3 w-3" />}
        {t(`specialty.common.state.${meta.state}`)}
      </Badge>
      <p className="text-xs text-muted">
        {t('specialty.common.createdBy', { name: meta.authorName ?? '—', at: formatDateTime(meta.createdAt, i18n.language) })}
        {meta.finalizedAt && ` · ${t('specialty.common.finalizedBy', { name: meta.finalizedByName ?? '—', at: formatDateTime(meta.finalizedAt, i18n.language) })}`}
        {meta.correctionReason && ` · ${t('specialty.common.correctionOf', { reason: meta.correctionReason })}`}
      </p>
      <div className="ml-auto flex flex-wrap items-center gap-2 print:hidden">
        {sorted.length > 1 && (
          <Select aria-label={t('specialty.common.versions')} className="h-11 w-auto" value={meta.id} onChange={(e) => onSelect(e.target.value)}>
            {sorted.map((v) => (
              <option key={v.id} value={v.id}>{t('specialty.common.versionN', { n: v.revision })} · {t(`specialty.common.state.${v.state}`)}</option>
            ))}
          </Select>
        )}
        {writable && !finalized && (
          <Button variant="secondary" className="h-11" disabled={dirty} title={dirty ? t('specialty.common.saveFirst') : undefined} onClick={() => setAsking('finalize')}>
            <Lock aria-hidden className="h-4 w-4" />{t('specialty.common.finalize')}
          </Button>
        )}
        {writable && finalized && latest && (
          <Button variant="secondary" className="h-11" onClick={() => setAsking('correct')}>
            <Pencil aria-hidden className="h-4 w-4" />{t('specialty.common.correct')}
          </Button>
        )}
      </div>

      <Modal open={asking === 'finalize'} onOpenChange={(o) => !o && setAsking(null)} title={t('specialty.common.finalize')} description={t('specialty.common.finalizeHint')}>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setAsking(null)}>{t('specialty.common.cancel')}</Button>
          <Button loading={finalize.isPending} onClick={() => finalize.mutate(undefined)}>{t('specialty.common.finalize')}</Button>
        </div>
      </Modal>
      <Modal open={asking === 'correct'} onOpenChange={(o) => !o && setAsking(null)} title={t('specialty.common.correct')} description={t('specialty.common.correctHint')}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); correct.mutate(undefined) }}>
          <Field label={t('specialty.common.reason')}>
            {(a) => <Textarea {...a} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAsking(null)}>{t('specialty.common.cancel')}</Button>
            <Button type="submit" loading={correct.isPending} disabled={!reason.trim()}>{t('specialty.common.correct')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export function useChartList<T>(patientId: string, kind: ChartKind) {
  return useQuery({ queryKey: chartKey(patientId, kind), queryFn: () => get<T[]>(chartUrl(patientId, kind)), refetchOnWindowFocus: false })
}

/** The newest revision of every series, in the order the server listed them. */
export function latestPerSeries<T extends { meta: Meta }>(items: T[]): T[] {
  const latest = new Map<string, T>()
  for (const item of items) {
    const known = latest.get(item.meta.seriesId)
    if (!known || known.meta.revision < item.meta.revision) latest.set(item.meta.seriesId, item)
  }
  return [...latest.values()]
}

/** Reports unsaved changes of the mounted form to the guard. */
export function useDirty(guard: Guard, dirty: boolean) {
  const { setDirty } = guard
  useEffect(() => {
    setDirty(dirty)
    return () => setDirty(false)
  }, [setDirty, dirty])
}

/** Tells the record bar, which lives outside the form, whether there are unsaved edits. */
export function useReport(dirty: boolean, report: ((dirty: boolean) => void) | undefined) {
  useEffect(() => {
    report?.(dirty)
  }, [report, dirty])
}
