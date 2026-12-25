import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, ShieldAlert, XCircle } from '@/components/icons'
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { useClinic } from '../schedule/queries'
import { formatDateTime } from '../schedule/time'
import { formatDate } from './forecast'
import type { SterileAlert, SterileCycle } from './SterilizationApi'
import { ExposureDialog, ReasonDialog } from './SterilizationDialogs'

/** Warns, on every tab of the operations page, about failed cycles that already reached patients. */
export function SterilizationAlerts() {
  const { t } = useTranslation()
  const [shown, setShown] = useState<SterileAlert | null>(null)
  const q = useQuery({ queryKey: ['sterilization', 'alerts'], queryFn: () => get<SterileAlert[]>('/api/sterilization/alerts') })
  // A failed check must be visible: silence would read as "nothing to worry about".
  if (q.isError) return <div className="mb-4"><ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /></div>
  if (!q.data?.length) return null
  return (
    <div role="alert" className="mb-4 rounded-card border border-danger/40 bg-danger/10 p-4">
      <h2 className="flex items-center gap-2 font-semibold text-danger"><ShieldAlert className="size-5 shrink-0" aria-hidden />{t('sterilization.alert')}</h2>
      <ul className="mt-2 space-y-1 text-sm">
        {q.data.map((a) => (
          <li key={a.cycleId} className="flex flex-wrap items-center justify-between gap-2">
            <span className="break-words">{t('sterilization.alertRow', { label: a.packLabel, n: a.visits, reason: a.reason })}</span>
            <Button size="sm" variant="secondary" className="min-h-11" onClick={() => setShown(a)}>{t('sterilization.who')}</Button>
          </li>
        ))}
      </ul>
      <ExposureDialog cycleId={shown?.cycleId ?? null} batchCode={shown?.batchCode ?? ''} onClose={() => setShown(null)} />
    </div>
  )
}

export function CycleJournal({ onAdd }: { onAdd: (() => void) | null }) {
  const { t, i18n } = useTranslation()
  const { timeZone } = useClinic()
  const write = useAuth().can(P.inventoryWrite)
  const [recalling, setRecalling] = useState<SterileCycle | null>(null)
  const [exposure, setExposure] = useState<SterileCycle | null>(null)
  const q = useQuery({ queryKey: ['sterilization', 'cycles'], queryFn: () => get<SterileCycle[]>('/api/sterilization/cycles') })
  if (q.isError) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
  if (!q.data) return <Skeleton className="h-40" />
  if (!q.data.length) return <EmptyState title={t('ops.noCycles')} action={onAdd ? <Button variant="secondary" className="min-h-11" onClick={onAdd}>{t('ops.addCycle')}</Button> : undefined} />
  return (
    <>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-muted"><th className="p-3">{t('ops.when')}</th><th className="p-3">{t('sterilization.label')}</th><th className="p-3">{t('ops.autoclave')}</th><th className="p-3">{t('ops.program')}</th><th className="p-3">{t('ops.result')}</th><th className="p-3">{t('sterilization.actions')}</th></tr></thead>
          <tbody>
            {q.data.map((c) => (
              <tr key={c.id} className="border-t border-line align-top">
                <td className="p-3">{formatDateTime(c.runAt, timeZone, i18n.language)}</td>
                <td className="p-3"><div className="font-mono">{c.packLabel}</div>{c.passed && !c.recalledAt && <div className="text-xs text-muted">{t('sterilization.expires', { date: formatDate(c.expiresOn, i18n.language) })}</div>}</td>
                <td className="p-3">{c.equipmentName}</td>
                <td className="p-3">{c.program}</td>
                <td className="p-3">
                  {c.recalledAt ? <Badge tone="danger"><XCircle className="mr-1 size-3.5" />{t('sterilization.recalled')}</Badge>
                    : c.passed ? <Badge tone="success"><CheckCircle2 className="mr-1 size-3.5" />{t('ops.passed')}</Badge>
                      : <Badge tone="danger"><XCircle className="mr-1 size-3.5" />{t('ops.failed')}</Badge>}
                  {(c.recallReason ?? c.note) && <div className="mt-1 text-xs text-muted">{c.recallReason ?? c.note}</div>}
                </td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-2">
                    {c.visits > 0 && <Button size="sm" variant="secondary" className="min-h-11" onClick={() => setExposure(c)}>{t('sterilization.visits', { n: c.visits })}</Button>}
                    {write && c.passed && !c.recalledAt && <Button size="sm" variant="ghost" className="min-h-11" onClick={() => setRecalling(c)}>{t('sterilization.recall')}</Button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <ReasonDialog title={t('sterilization.recallTitle', { batch: recalling?.batchCode ?? '' })} description={t('sterilization.recallHint')}
        path={recalling ? `/api/sterilization/cycles/${recalling.id}/recall` : null} onClose={() => setRecalling(null)} />
      <ExposureDialog cycleId={exposure?.id ?? null} batchCode={exposure?.batchCode ?? ''} onClose={() => setExposure(null)} />
    </>
  )
}
