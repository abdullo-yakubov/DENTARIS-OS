import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarPlus, CoinsIcon } from '@/components/icons'
import { Modal } from '@/components/ui/dialog'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { AttributionSection } from './AttributionSection'
import { isoDay, localDay, parseAmount, statusTone, type PayBasis, type PayRule, type PayrollEmployee, type PayrollRun, type RunSummary } from './types'

export function PayrollPage() {
  const { t } = useTranslation()
  const format = useFormat()
  const { can } = useAuth()
  const manage = can(P.payrollManage)
  const [calculating, setCalculating] = useState(false)
  const [terms, setTerms] = useState<PayrollEmployee | null>(null)
  const runs = useQuery({ queryKey: ['payroll', 'runs'], queryFn: () => get<RunSummary[]>('/api/payroll/runs') })
  const employees = useQuery({ queryKey: ['payroll', 'employees'], queryFn: () => get<PayrollEmployee[]>('/api/payroll/employees') })

  const describe = (r: PayRule) => t(`payroll.rule.${r.basis}`, { percent: format.number(r.percent), fixed: format.money(r.fixedAmount) })

  return (
    <div>
      <PageHeader title={t('payroll.title')} subtitle={t('payroll.subtitle')}
        actions={manage && <Button className="h-11" onClick={() => setCalculating(true)}><CoinsIcon className="size-4" />{t('payroll.calculate')}</Button>} />
      <p className="mb-4 rounded-card border border-line bg-surface-2 p-3 text-sm">{t('payroll.noTaxes')}</p>

      <section className="mb-8" aria-labelledby="payroll-runs">
        <h2 id="payroll-runs" className="mb-3 text-lg font-semibold">{t('payroll.runs')}</h2>
        {runs.isError ? <ErrorState message={errorMessage(runs.error, t)} onRetry={() => void runs.refetch()} />
          : !runs.data ? <Skeleton className="h-32" />
          : runs.data.length === 0 ? <Card><EmptyState title={t('payroll.noRuns')} hint={t('payroll.noRunsHint')} /></Card>
          : (
            <Card>
              <ul className="divide-y divide-line">
                {runs.data.map((r) => (
                  <li key={r.id}>
                    <Link to={`/payroll/${r.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-surface-2">
                      <span className="font-medium">{format.date(localDay(r.periodStart))} – {format.date(localDay(r.periodEnd))}</span>
                      <span className="flex flex-wrap items-center gap-3 text-sm">
                        <span className="text-muted">{t('payroll.people', { count: r.employees })}</span>
                        <span className="font-semibold tabular-nums">{format.money(r.total)}</span>
                        <Badge tone={statusTone[r.status]}>{t(`payroll.status.${r.status}`)}</Badge>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
      </section>

      <section aria-labelledby="payroll-terms">
        <h2 id="payroll-terms" className="mb-1 text-lg font-semibold">{t('payroll.terms')}</h2>
        <p className="mb-3 text-sm text-muted">{t('payroll.termsHint')}</p>
        {employees.isError ? <ErrorState message={errorMessage(employees.error, t)} onRetry={() => void employees.refetch()} />
          : !employees.data ? <Skeleton className="h-48" />
          : (
            <Card>
              <ul className="divide-y divide-line">
                {employees.data.map((e) => (
                  <li key={e.userId} className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words font-medium">{e.name} {!e.isActive && <Badge>{t('payroll.inactive')}</Badge>}</p>
                        <p className="text-xs text-muted">{e.roles.map((r) => t(`users.roles.${r}`)).join(', ')}</p>
                        <p className="text-sm">{e.rule ? describe(e.rule) : <span className="text-muted">{t('payroll.noTerms')}</span>}</p>
                      </div>
                      {manage && <Button variant="secondary" className="h-11" onClick={() => setTerms(e)}><CalendarPlus className="size-4" />{t('payroll.newTerms')}</Button>}
                    </div>
                    {e.history.length > 0 && (
                      <details className="text-sm">
                        <summary className="flex min-h-11 cursor-pointer items-center text-muted">{t('payroll.history')} ({e.history.length})</summary>
                        <ul className="space-y-1">
                          {e.history.map((r) => (
                            <li key={`${r.effectiveFrom}-${r.version}`} className="break-words">
                              <span className={r.superseded ? 'text-muted line-through' : undefined}>{t('payroll.from', { date: format.date(localDay(r.effectiveFrom)) })}: {describe(r)}</span>
                              {r.superseded && <> <Badge>{t('payroll.superseded')}</Badge></>}
                              <span className="block text-xs text-muted">
                                {t('payroll.savedAt', { date: format.dateTime(r.createdAt) })}
                                {r.reason ? ` · ${t('payroll.reason')}: ${r.reason}` : ''}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
      </section>

      {manage && can(P.financeRead) && <AttributionSection />}

      <Modal open={calculating} onOpenChange={setCalculating} title={t('payroll.calculate')} description={t('payroll.calculateHint')}>
        <CalculateForm />
      </Modal>
      <Modal open={terms !== null} onOpenChange={(o) => !o && setTerms(null)} title={t('payroll.newTerms')} description={terms?.name}>
        {terms && <TermsForm employee={terms} onDone={() => setTerms(null)} />}
      </Modal>
    </div>
  )
}

function CalculateForm() {
  const { t } = useTranslation()
  const toast = useToast()
  const navigate = useNavigate()
  const client = useQueryClient()
  const now = new Date()
  const [start, setStart] = useState(() => isoDay(new Date(now.getFullYear(), now.getMonth() - 1, 1)))
  const [end, setEnd] = useState(() => isoDay(new Date(now.getFullYear(), now.getMonth(), 0)))
  const [note, setNote] = useState('')
  const create = useMutation({
    mutationFn: () => post<PayrollRun>('/api/payroll/runs', { periodStart: start, periodEnd: end, note: note.trim() || null }),
    onSuccess: (run) => {
      client.setQueryData(['payroll', 'run', run.id], run)
      void client.invalidateQueries({ queryKey: ['payroll', 'runs'] })
      void navigate(`/payroll/${run.id}`)
    },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const errors = fieldErrors(create.error)
  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate() }
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('payroll.periodStart')} error={errors.periodStart}>{(a) => <Input {...a} type="date" required className="h-11" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
        <Field label={t('payroll.periodEnd')} error={errors.periodEnd}>{(a) => <Input {...a} type="date" required min={start} className="h-11" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
      </div>
      <Field label={t('payroll.note')} error={errors.note}>{(a) => <Input {...a} maxLength={500} className="h-11" value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <p className="text-sm text-muted">{t('payroll.fixedOnce')}</p>
      <Button type="submit" className="h-11 w-full" loading={create.isPending}>{t('payroll.calculate')}</Button>
    </form>
  )
}

function TermsForm({ employee, onDone }: { employee: PayrollEmployee; onDone: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const client = useQueryClient()
  const [from, setFrom] = useState(() => isoDay(new Date()))
  const [percent, setPercent] = useState(String(employee.rule?.percent ?? 0))
  const [fixedAmount, setFixedAmount] = useState(String(employee.rule?.fixedAmount ?? 0))
  const [basis, setBasis] = useState<PayBasis>(employee.rule?.basis ?? 'Work')
  const [reason, setReason] = useState('')
  // Terms already saved for this date are never edited: a new version replaces them and says why.
  const replacing = employee.history.some((h) => h.effectiveFrom === from)
  const add = useMutation({
    mutationFn: () => post<PayrollEmployee>('/api/payroll/rules', {
      userId: employee.userId, effectiveFrom: from, percent: parseAmount(percent), fixedAmount: parseAmount(fixedAmount), basis, reason: replacing ? reason.trim() : null,
    }),
    onSuccess: () => {
      // Drafts that cover the new date become out of date, so everything under payroll is refetched.
      void client.invalidateQueries({ queryKey: ['payroll'] })
      toast.success(t('common.saved'))
      onDone()
    },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const errors = fieldErrors(add.error)
  const valid = [percent, fixedAmount].every((v) => v.trim() !== '' && Number.isFinite(parseAmount(v)) && parseAmount(v) >= 0) && (!replacing || reason.trim() !== '')
  const submit = (e: FormEvent) => { e.preventDefault(); if (valid) add.mutate() }
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label={t('payroll.effectiveFrom')} error={errors.effectiveFrom}>{(a) => <Input {...a} type="date" required className="h-11" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
      <Field label={t('payroll.basis')} error={errors.basis} hint={t(`payroll.basisHint.${basis}`)}>{(a) => (
        <Select {...a} className="h-11" value={basis} onChange={(e) => setBasis(e.target.value as PayBasis)}>
          <option value="Work">{t('payroll.basisName.Work')}</option>
          <option value="Payments">{t('payroll.basisName.Payments')}</option>
        </Select>
      )}</Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('payroll.percent')} error={errors.percent}>{(a) => <Input {...a} inputMode="decimal" required className="h-11" value={percent} onChange={(e) => setPercent(e.target.value)} />}</Field>
        <Field label={t('payroll.fixedAmount')} error={errors.fixedAmount}>{(a) => <Input {...a} inputMode="decimal" required className="h-11" value={fixedAmount} onChange={(e) => setFixedAmount(e.target.value)} />}</Field>
      </div>
      {replacing && (
        <Field label={t('payroll.replaceReason')} error={errors.reason} hint={t('payroll.replaceHint')}>
          {(a) => <Input {...a} required maxLength={300} className="h-11" value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
      )}
      <p className="text-sm text-muted">{t('payroll.termsFinal')}</p>
      <Button type="submit" className="h-11 w-full" disabled={!valid} loading={add.isPending}>{t('common.save')}</Button>
    </form>
  )
}
