import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowLeft } from '@/components/icons'
import { Badge, Button, Card, ErrorState, Field, Input, Skeleton, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { intlLocale } from '@/lib/format'
import { fullName } from '@/lib/utils'
import { fieldValue, MERGE_FIELDS, type MergeCard, type MergeCompare, type MergeField } from './mergeModel'

/** Two cards side by side. Only administrative data and record counts are shown: no clinical content reaches this screen. */
export function MergeCompareView({ ids, onSwap, onClose }: { ids: { master: string; merged: string }; onSwap: () => void; onClose: () => void }) {
  const { t } = useTranslation()
  const q = useQuery({
    queryKey: ['merge-compare', ids.master, ids.merged],
    queryFn: () => get<MergeCompare>(`/api/patients/merge/compare?master=${ids.master}&merged=${ids.merged}`),
  })
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onClose}><ArrowLeft size={16} /> {t('common.back')}</Button>
      {q.isLoading ? <Skeleton className="h-64 w-full" />
        : q.isError || !q.data ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        // A new pair (or swapped roles) starts with a clean form.
        : <CompareForm key={`${ids.master}:${ids.merged}`} data={q.data} onSwap={onSwap} onClose={onClose} />}
    </div>
  )
}

function CompareForm({ data, onSwap, onClose }: { data: MergeCompare; onSwap: () => void; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [take, setTake] = useState<MergeField[]>([])
  const [reason, setReason] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const { master, merged } = data
  const date = (value: string) => new Date(value).toLocaleDateString(intlLocale(i18n.language))
  const show = (card: MergeCard, field: MergeField) => {
    const value = fieldValue(card, field)
    if (!value) return t('merge.empty')
    if (field === 'BirthDate') return date(value)
    return field === 'Sex' ? t(`merge.sexes.${value}`) : value
  }
  const differing = MERGE_FIELDS.filter((f) => fieldValue(master, f) !== fieldValue(merged, f))

  const merge = useMutation({
    mutationFn: () => post('/api/patients/merge', { masterId: master.id, mergedId: merged.id, takeFromMerged: take, reason: reason.trim(), confirmation: confirmation.trim() }),
    onSuccess: () => {
      // Records of many modules changed owner, so every cached view may be stale.
      void qc.invalidateQueries()
      toast.success(t('merge.done'))
      onClose()
    },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const dismiss = useMutation({
    mutationFn: () => post('/api/patients/merge/dismiss', { patientAId: master.id, patientBId: merged.id }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['merge-candidates'] }); toast.success(t('merge.dismissed')); onClose() },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const errors = fieldErrors(merge.error)
  const ready = data.blockers.length === 0 && reason.trim().length > 0 && confirmation.trim() === String(merged.number)

  const card = (c: MergeCard, isMaster: boolean) => (
    <Card className={`p-4 ${isMaster ? 'border-accent' : ''}`}>
      <Badge tone={isMaster ? 'brand' : 'warning'}>{isMaster ? t('merge.main') : t('merge.willArchive')}</Badge>
      <h2 className="mt-2 break-words font-semibold">{fullName(c)}</h2>
      <p className="text-xs text-muted">{t('merge.number')}: {c.number} · {t('merge.created')}: {date(c.createdAt)}{c.isArchived && ` · ${t('patients.archived')}`}</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {MERGE_FIELDS.map((f) => (
          <div key={f} className="contents">
            <dt className="text-muted">{t(`merge.fields.${f}`)}</dt>
            <dd className="min-w-0 break-words">{show(c, f)}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button asChild size="sm" variant="ghost"><Link to={`/patients/${c.id}`}>{t('merge.openCard')}</Link></Button>
        {!isMaster && <Button size="sm" variant="secondary" onClick={onSwap}>{t('merge.makeMain')}</Button>}
      </div>
    </Card>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">{t('merge.compareTitle')}</h2>
          <p className="text-sm text-muted">{t('merge.score', { score: data.score })}{data.reasons.length > 0 && `: ${data.reasons.map((r) => t(`merge.reasons.${r.code}`)).join(' · ')}`}</p>
        </div>
        <Button variant="secondary" size="sm" loading={dismiss.isPending} onClick={() => dismiss.mutate()}>{t('merge.dismiss')}</Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">{card(master, true)}{card(merged, false)}</div>

      <Card className="p-4">
        <h3 className="font-semibold">{t('merge.chooseTitle')}</h3>
        <p className="text-xs text-muted">{differing.length ? t('merge.chooseHint') : t('merge.same')}</p>
        {differing.map((f) => (
          <fieldset key={f} className="mt-3 text-sm">
            <legend className="font-medium">{t(`merge.fields.${f}`)}</legend>
            {[false, true].map((fromMerged) => (
              <label key={String(fromMerged)} className="mt-1 flex items-start gap-2">
                <input type="radio" name={`field-${f}`} className="mt-1" checked={take.includes(f) === fromMerged}
                  onChange={() => setTake((current) => (fromMerged ? [...current, f] : current.filter((x) => x !== f)))} />
                <span className="min-w-0 break-words">{show(fromMerged ? merged : master, f)} <span className="text-xs text-muted">({fromMerged ? t('merge.takeOther') : t('merge.keepMain')})</span></span>
              </label>
            ))}
          </fieldset>
        ))}
      </Card>

      <Card className="p-4">
        <h3 className="font-semibold">{t('merge.countsTitle')}</h3>
        <p className="text-xs text-muted">{t('merge.countsHint')}</p>
        {data.counts.length === 0 ? <p className="mt-2 text-sm text-muted">{t('merge.countsNone')}</p> : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted"><tr><th scope="col" className="py-1 font-medium">{t('merge.kind')}</th><th scope="col" className="px-3 py-1 font-medium">{t('merge.ofMain')}</th><th scope="col" className="py-1 font-medium">{t('merge.ofOther')}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {data.counts.map((c) => (
                  <tr key={c.kind}><th scope="row" className="py-1 font-normal">{t(`merge.kinds.${c.kind}`, { defaultValue: t('merge.other', { name: c.kind }) })}</th><td className="px-3 py-1 tabular-nums">{c.master}</td><td className="py-1 tabular-nums">{c.merged}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.requiresClinicalReview && <p className="mt-3 flex items-start gap-2 text-sm text-warning"><AlertTriangle size={16} className="shrink-0" /> {t('merge.review')}</p>}
      </Card>

      <Card className="p-4">
        {data.blockers.length > 0 && (
          <div role="alert" className="mb-3 text-sm text-danger">
            <p className="font-medium">{t('merge.blockedTitle')}</p>
            <ul className="list-disc pl-5">{data.blockers.map((b) => <li key={b}>{t(`merge.codes.${b}`)}</li>)}</ul>
          </div>
        )}
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (ready) merge.mutate() }}>
          <h3 className="font-semibold">{t('merge.confirmTitle')}</h3>
          <Field label={t('merge.reason')} error={errors.reason}>{(a) => <Textarea {...a} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <Field label={t('merge.confirmation', { number: merged.number })} error={errors.confirmation}>{(a) => <Input {...a} required inputMode="numeric" autoComplete="off" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />}</Field>
          <div className="flex justify-end"><Button type="submit" variant="danger" loading={merge.isPending} disabled={!ready}>{t('merge.submit')}</Button></div>
        </form>
      </Card>
    </div>
  )
}
