import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Clock } from '@/components/clock/Clock'
import { shortDay } from '@/components/clock/format'
import { useMinuteNow } from '@/components/clock/useMinuteNow'
import { addDays, dateKey, resolveTimeZone, zonedParts } from '@/components/clock/zone'
import { CalendarCheck, CalendarPlus, CheckCircle2, UserPlus, Users, Wallet } from '@/components/icons'
import { KpiCard } from '@/components/ui/kpi'
import { Button, Card, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import type { Analytics, Appointment, ClinicSettings, Paged, Patient } from '@/lib/types'
import { buildAttention } from './attention'
import { AttentionList } from './AttentionList'
import { dayPart, type Reminder, type ScheduleDay, type StockForecast, type WaitEntry } from './schedule'
import { LoadBlocks, TodayBlocks } from './TodayBlocks'
import { EmptyLine } from '@/features/patients/EmptyLine'
import { intlLocale } from '@/lib/format'

const WeekChart = lazy(() => import('./Chart'))
const Analytics3D = lazy(() => import('./Analytics3D'))
const REFRESH = 60_000
const QUIET_LINK = 'inline-flex min-h-11 items-center font-medium text-brand hover:underline'

export function DashboardPage() {
  const { t, i18n } = useTranslation()
  const { user, can } = useAuth()
  const now = useMinuteNow()
  const seesSchedule = can(P.appointmentsRead)
  const seesStock = can(P.inventoryRead)

  const clinic = useQuery({ queryKey: ['clinic-settings'], queryFn: () => get<ClinicSettings>('/api/clinic') })
  const timeZone = resolveTimeZone(clinic.data?.timeZoneId)
  const today = dateKey(now, timeZone)

  // The date depends on the clinic zone, so wait for the settings to succeed or fail first.
  const day = useQuery({
    queryKey: ['schedule-day', today], enabled: seesSchedule && !clinic.isLoading, refetchInterval: REFRESH, retry: 1,
    queryFn: () => get<ScheduleDay>(`/api/schedule/day?date=${today}`),
  })
  const reminders = useQuery({ queryKey: ['reminders', 24], enabled: seesSchedule, refetchInterval: REFRESH, retry: 1, queryFn: () => get<Reminder[]>('/api/reminders?hours=24') })
  const waitlist = useQuery({ queryKey: ['waitlist'], enabled: seesSchedule, retry: 1, queryFn: () => get<WaitEntry[]>('/api/waitlist') })
  const forecast = useQuery({ queryKey: ['stock-forecast'], enabled: seesStock, retry: 1, queryFn: () => get<StockForecast[]>('/api/inventory/forecast') })

  const sources = [
    { name: t('home.source.visits'), allowed: seesSchedule, query: day },
    { name: t('home.source.reminders'), allowed: seesSchedule, query: reminders },
    { name: t('home.source.stock'), allowed: seesStock, query: forecast },
    { name: t('home.source.waitlist'), allowed: seesSchedule, query: waitlist },
  ].filter((s) => s.allowed)
  const attention = buildAttention({ now, visits: day.data?.visits, reminders: reminders.data, forecast: forecast.data, waitlist: waitlist.data })

  // Secondary figures: the next seven clinic days.
  const weekFrom = addDays(today, -1)
  const weekTo = addDays(today, 8)
  const appts = useQuery({
    queryKey: ['appointments', 'week', today], enabled: seesSchedule,
    queryFn: () => get<Appointment[]>(`/api/appointments?from=${encodeURIComponent(`${weekFrom}T00:00:00Z`)}&to=${encodeURIComponent(`${weekTo}T00:00:00Z`)}`),
  })
  const patients = useQuery({ queryKey: ['patients-count'], enabled: can(P.patientsRead), queryFn: () => get<Paged<Patient>>('/api/patients?pageSize=1') })
  const analytics = useQuery({ queryKey: ['analytics'], enabled: can(P.financeRead), queryFn: () => get<Analytics>('/api/analytics/overview?months=6') })

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(today, i))
  const active = (appts.data ?? []).filter((a) => a.status !== 'Cancelled' && a.status !== 'NoShow')
  const perDay = weekDays.map((key) => active.filter((a) => dateKey(a.startsAt, timeZone) === key))
  const labels = weekDays.map((key) => shortDay(zonedParts(`${key}T12:00:00Z`, 'UTC'), i18n.language))
  const todays = perDay[0] ?? []

  const role = user?.roles[0]
  const greeting = t(`home.greeting.${dayPart(zonedParts(now, timeZone).hour)}`, { name: user?.fullName.split(' ')[0] ?? '' })

  return (
    <div className="space-y-4">
      <PageHeader title={greeting} subtitle={role ? t(`users.roles.${role}`) : undefined}
        actions={<div className="flex flex-wrap gap-2">
          {can(P.patientsWrite) && <Button asChild variant="secondary" className="h-11 whitespace-nowrap"><Link to="/patients?new=1"><UserPlus size={16} /> {t('dashboard.newPatient')}</Link></Button>}
          {can(P.appointmentsWrite) && <Button asChild className="h-11 whitespace-nowrap"><Link to="/schedule?new=1"><CalendarPlus size={16} /> {t('dashboard.newAppointment')}</Link></Button>}
        </div>} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="min-w-0 p-3 lg:col-span-2 lg:grid lg:place-items-center lg:p-5">
          <Clock timeZoneId={clinic.data?.timeZoneId ?? null} workdayStart={clinic.data?.workdayStart ?? null} workdayEnd={clinic.data?.workdayEnd ?? null} />
        </Card>
        <AttentionList className="lg:col-span-3" items={attention} timeZone={timeZone} today={today}
          allowed={sources.length > 0}
          loading={sources.some((s) => s.query.data === undefined && !s.query.error)}
          failures={sources.filter((s) => s.query.error && s.query.data === undefined).map((s) => ({ name: s.name, retry: () => void s.query.refetch() }))} />
      </div>

      <TodayBlocks allowed={seesSchedule} query={day} now={now} timeZone={timeZone} userId={user?.id} />

      <section aria-labelledby="home-figures" className="space-y-4 pt-4">
        <h2 id="home-figures" className="text-sm font-semibold text-muted">{t('home.figures')}</h2>
        <LoadBlocks allowed={seesSchedule} query={day} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {seesSchedule && !appts.isError && <KpiCard icon={CalendarCheck} tone="teal" label={t('dashboard.visitsToday')} value={todays.length} loading={appts.isLoading} hint={t('home.visitsHint')} />}
          {can(P.patientsRead) && !patients.isError && <KpiCard icon={Users} tone="blue" label={t('dashboard.patientsTotal')} value={patients.data?.total ?? 0} loading={patients.isLoading} hint={t('home.patientsHint')} />}
          {seesSchedule && !appts.isError && <KpiCard icon={CheckCircle2} tone="amber" label={t('dashboard.completed')} value={todays.filter((a) => a.status === 'Completed').length} loading={appts.isLoading} hint={t('home.completedHint')} />}
          {can(P.financeRead) && !analytics.isError && <KpiCard icon={Wallet} tone="rose" label={t('dashboard.debt')} value={analytics.data?.outstandingDebt ?? 0} loading={analytics.isLoading}
            format={(n) => `${Math.round(n).toLocaleString(intlLocale(i18n.language))} ${analytics.data?.currency ?? ''}`} hint={analytics.data ? `${t('home.debtHint')} ${t('dashboard.openInvoices')}: ${analytics.data.openInvoices}` : undefined} />}
        </div>
        {seesSchedule && (
          <Card className="min-w-0 p-5">
            <h3 className="mb-2 font-semibold">{t('dashboard.next7')}</h3>
            {appts.isError ? <ErrorState onRetry={() => void appts.refetch()} /> : appts.isLoading ? <Skeleton className="h-56" /> : perDay.every((d) => d.length === 0) ? (
              <EmptyLine text={t('home.weekEmpty')} action={<Link to="/schedule" className={QUIET_LINK}>{t('home.openSchedule')}</Link>} />
            ) : (
              <Suspense fallback={<Skeleton className="h-56" />}><WeekChart labels={labels} values={perDay.map((d) => d.length)} ariaLabel={t('dashboard.next7')} /></Suspense>
            )}
          </Card>
        )}
        {can(P.financeRead) && analytics.isError && <Card><ErrorState onRetry={() => void analytics.refetch()} /></Card>}
        {can(P.financeRead) && analytics.data && <Suspense fallback={<Skeleton className="h-80" />}><Analytics3D data={analytics.data} /></Suspense>}
      </section>
    </div>
  )
}
