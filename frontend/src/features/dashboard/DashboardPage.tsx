import { useQuery } from '@tanstack/react-query'
import { CalendarCheck, CalendarPlus, CheckCircle2, UserPlus, Users, Wallet } from 'lucide-react'
import { lazy, Suspense, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { KpiCard } from '@/components/ui/kpi'
import type { Analytics, Appointment, Paged, Patient } from '@/lib/types'
import { statusTone } from '../schedule/status'

const WeekChart = lazy(() => import('./Chart'))
const Analytics3D = lazy(() => import('./Analytics3D'))
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

export function DashboardPage() {
  const { t, i18n } = useTranslation()
  const { user, can } = useAuth()
  const range = useMemo(() => { const from = startOfDay(new Date()); const to = new Date(from); to.setDate(to.getDate() + 7); return { from, to } }, [])
  const appts = useQuery({
    queryKey: ['appointments', 'week', range.from.toISOString()],
    enabled: can(P.appointmentsRead),
    queryFn: () => get<Appointment[]>(`/api/appointments?from=${encodeURIComponent(range.from.toISOString())}&to=${encodeURIComponent(range.to.toISOString())}`),
  })
  const patients = useQuery({ queryKey: ['patients-count'], enabled: can(P.patientsRead), queryFn: () => get<Paged<Patient>>('/api/patients?pageSize=1') })

  const analytics = useQuery({ queryKey: ['analytics'], enabled: can(P.financeRead), queryFn: () => get<Analytics>('/api/analytics/overview?months=6') })

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(range.from); d.setDate(d.getDate() + i); return d }), [range])
  const labels = useMemo(() => days.map((d) => d.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric' })), [days, i18n.language])
  const active = (appts.data ?? []).filter((a) => a.status !== 'Cancelled' && a.status !== 'NoShow')
  const values = days.map((d) => active.filter((a) => startOfDay(new Date(a.startsAt)).getTime() === d.getTime()).length)
  const today = active.filter((a) => startOfDay(new Date(a.startsAt)).getTime() === range.from.getTime())
  const now = Date.now()
  const upcoming = today.filter((a) => new Date(a.endsAt).getTime() >= now).slice(0, 6)
  const time = (iso: string) => new Date(iso).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })

  return (
    <div>
      <PageHeader title={t('dashboard.greeting', { name: user?.fullName.split(' ')[0] })} subtitle={new Date().toLocaleDateString(i18n.language, { dateStyle: 'full' })}
        actions={<>
          {can(P.patientsWrite) && <Button asChild variant="secondary"><Link to="/patients?new=1"><UserPlus size={16} /> {t('dashboard.newPatient')}</Link></Button>}
          {can(P.appointmentsWrite) && <Button asChild><Link to="/schedule?new=1"><CalendarPlus size={16} /> {t('dashboard.newAppointment')}</Link></Button>}
        </>} />
      <div className="rise-in grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard icon={CalendarCheck} tone="teal" label={t('dashboard.visitsToday')} value={today.length} loading={appts.isLoading} />
        <KpiCard icon={Users} tone="blue" label={t('dashboard.patientsTotal')} value={patients.data?.total ?? 0} loading={patients.isLoading} />
        <KpiCard icon={CheckCircle2} tone="amber" label={t('dashboard.completed')} value={today.filter((a) => a.status === 'Completed').length} loading={appts.isLoading} />
        {can(P.financeRead) && <KpiCard icon={Wallet} tone="rose" label={t('dashboard.debt')} value={analytics.data?.outstandingDebt ?? 0} loading={analytics.isLoading}
          format={(n) => `${Math.round(n).toLocaleString(i18n.language)} ${analytics.data?.currency ?? ''}`} hint={analytics.data ? `${t('dashboard.openInvoices')}: ${analytics.data.openInvoices}` : undefined} />}
      </div>
      {can(P.financeRead) && analytics.data && <Suspense fallback={<Skeleton className="mt-4 h-80" />}><Analytics3D data={analytics.data} /></Suspense>}
      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-3">
          <h2 className="mb-2 font-semibold">{t('dashboard.next7')}</h2>
          {appts.isError ? <ErrorState onRetry={() => void appts.refetch()} /> : appts.isLoading ? <Skeleton className="h-56" /> : (
            <Suspense fallback={<Skeleton className="h-56" />}><WeekChart labels={labels} values={values} ariaLabel={t('dashboard.next7')} /></Suspense>
          )}
        </Card>
        <Card className="p-5 lg:col-span-2">
          <h2 className="mb-2 font-semibold">{t('dashboard.upcoming')}</h2>
          {appts.isLoading ? <Skeleton className="h-40" /> : upcoming.length === 0 ? <EmptyState title={t('dashboard.noUpcoming')} /> : (
            <ul className="divide-y divide-line">
              {upcoming.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-3">
                  <span className="w-12 text-sm font-semibold tabular-nums">{time(a.startsAt)}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{a.patientName}</span><span className="block truncate text-xs text-muted">{a.dentistName}</span></span>
                  <Badge tone={statusTone(a.status)}>{t(`schedule.status.${a.status}`)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
