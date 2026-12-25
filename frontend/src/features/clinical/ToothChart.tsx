import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { ToothEntry, ToothEntryKind } from '@/lib/types'
import { Odontogram, type Dentition } from './Odontogram'
import { intlLocale } from '@/lib/format'

const TeethViewer3D = lazy(() => import('./TeethViewer3D'))
const webgl = (() => { try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false } })()

const KINDS: ToothEntryKind[] = ['Finding', 'Diagnosis', 'ExistingRestoration', 'PlannedProcedure', 'CompletedProcedure']

export function ToothChart({ patientId }: { patientId: string }) {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const [dentition, setDentition] = useState<Dentition>('permanent')
  const [selected, setSelected] = useState<number | null>(null)
  const [view, setView] = useState<'2d' | '3d'>('2d')
  const [showResolved, setShowResolved] = useState(false)
  const [kind, setKind] = useState<ToothEntryKind>('Finding')
  const [code, setCode] = useState('')
  const [surfaces, setSurfaces] = useState('')
  const [note, setNote] = useState('')
  const [resolving, setResolving] = useState<{ id: string; reason: string } | null>(null)

  const key = ['chart', patientId, showResolved]
  const q = useQuery({ queryKey: key, queryFn: () => get<ToothEntry[]>(`/api/patients/${patientId}/chart?includeResolved=${showResolved}`) })
  const refresh = () => qc.invalidateQueries({ queryKey: ['chart', patientId] })
  const onError = (e: unknown) => toast.error(errorMessage(e, t))

  const add = useMutation({
    mutationFn: () => post(`/api/patients/${patientId}/chart`, { tooth: selected, surfaces: surfaces || null, kind, code, note: note || null, sourceEntryId: null }),
    onSuccess: () => { setCode(''); setSurfaces(''); setNote(''); void refresh() }, onError,
  })
  const resolve = useMutation({
    mutationFn: (r: { id: string; reason: string }) => post(`/api/patients/${patientId}/chart/${r.id}/resolve`, { reason: r.reason }),
    onSuccess: () => { setResolving(null); void refresh() }, onError,
  })

  const entries = q.data ?? []
  const forTooth = selected ? entries.filter((e) => e.tooth === selected) : []
  const canWrite = can(P.clinicalWrite)
  /** Chosen surfaces belong to one tooth. */
  const selectTooth = (n: number) => { if (n !== selected) setSurfaces(''); setSelected(n) }

  return (
    <Card className="mt-4 p-3 sm:p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('chart.title')}</h2>
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" className="flex gap-1">
            {(['permanent', 'primary'] as const).map((d) => (
              <Button key={d} size="sm" variant={dentition === d ? 'primary' : 'secondary'} aria-pressed={dentition === d}
                onClick={() => { setDentition(d); setSelected(null); setSurfaces('') }}>{t(`chart.${d}`)}</Button>
            ))}
          </div>
          <div role="group" className="flex gap-1">
            {(['2d', '3d'] as const).map((v) => (
              <Button key={v} size="sm" variant={view === v ? 'primary' : 'secondary'} aria-pressed={view === v} onClick={() => setView(v)}>{t(`chart.view${v}`)}</Button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} /> {t('chart.showResolved')}</label>
        </div>
      </div>
      <p role="note" className="mb-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">{t('chart.unvalidated')}</p>

      {q.isLoading ? <Skeleton className="h-40 w-full" />
        : q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : view === '3d'
          ? (webgl ? <Suspense fallback={<Skeleton className="h-80 w-full" />}><TeethViewer3D patientId={patientId} entries={entries} selected={selected} dentition={dentition} surfaces={surfaces}
              onSelect={selectTooth} onSurfaces={canWrite ? setSurfaces : undefined} /></Suspense>
            : <p className="text-sm text-muted">{t('chart.no3d')}</p>)
          : <Odontogram entries={entries} selected={selected} dentition={dentition} surfaces={surfaces} onSelect={selectTooth} onSurfaces={canWrite ? setSurfaces : undefined} />}

      {/* The live region stays mounted; the hint to pick a tooth belongs to the chart above. */}
      <div aria-live="polite">
        {selected !== null && (
          <div className="mt-4 border-t border-line pt-4">
            <h3 className="mb-2 text-sm font-semibold">{t('chart.tooth')} {selected}</h3>
            {forTooth.length === 0 ? <p className="text-sm text-muted">{t('chart.empty')}</p> : (
              <ul className="divide-y divide-line">
                {forTooth.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <div>
                      <Badge tone={e.resolvedAt ? 'neutral' : 'blue'}>{t(`chart.kinds.${e.kind}`)}</Badge>{' '}
                      <span className="font-medium">{e.code}</span>{e.surfaces && <span className="text-muted"> · {e.surfaces}</span>}
                      {e.note && <p className="text-muted">{e.note}</p>}
                      <p className="text-xs text-muted">{new Date(e.recordedAt).toLocaleString(intlLocale(i18n.language))}
                        {e.resolvedAt && <> · {t('chart.resolvedAt')} {new Date(e.resolvedAt).toLocaleDateString(intlLocale(i18n.language))}: {e.resolutionReason}</>}</p>
                    </div>
                    {canWrite && !e.resolvedAt && (resolving?.id === e.id ? (
                      <form className="flex items-end gap-2" onSubmit={(ev) => { ev.preventDefault(); resolve.mutate(resolving) }}>
                        <Field label={t('chart.reason')}>{(a) => <Input {...a} required value={resolving.reason} onChange={(ev) => setResolving({ id: e.id, reason: ev.target.value })} />}</Field>
                        <Button type="submit" size="sm" loading={resolve.isPending}>{t('chart.resolve')}</Button>
                      </form>
                    ) : <Button size="sm" variant="ghost" onClick={() => setResolving({ id: e.id, reason: '' })}>{t('chart.resolve')}</Button>)}
                  </li>
                ))}
              </ul>
            )}
            {canWrite && (
              <form className="mt-3 grid gap-3 sm:grid-cols-4" onSubmit={(ev) => { ev.preventDefault(); add.mutate() }}>
                <Field label={t('chart.kind')}>{(a) => <Select {...a} value={kind} onChange={(ev) => setKind(ev.target.value as ToothEntryKind)}>{KINDS.map((k) => <option key={k} value={k}>{t(`chart.kinds.${k}`)}</option>)}</Select>}</Field>
                <Field label={t('chart.code')}>{(a) => <Input {...a} required maxLength={32} value={code} onChange={(ev) => setCode(ev.target.value)} />}</Field>
                <Field label={t('chart.surfaces')} hint={t('chart.surfaceHint')}>{(a) => <Input {...a} maxLength={5} value={surfaces} onChange={(ev) => setSurfaces(ev.target.value.toUpperCase())} />}</Field>
                <Field label={t('chart.note')}>{(a) => <Input {...a} maxLength={500} value={note} onChange={(ev) => setNote(ev.target.value)} />}</Field>
                <div className="sm:col-span-4"><Button type="submit" loading={add.isPending}>{t('chart.add')}</Button></div>
              </form>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}
