import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { timeIn } from '@/components/clock/zone'
import { Badge, Card } from '@/components/ui/primitives'
import { EmptyLine } from '@/features/patients/EmptyLine'
import { statusTone } from '../schedule/status'
import { Block, type BlockQuery } from './Block'
import { inProgressVisits, nextVisits, waitedMinutes, waitingVisits, type ScheduleDay, type ScheduleVisit } from './schedule'

interface Props { allowed: boolean; query: BlockQuery<ScheduleDay>; now: number; timeZone: string | undefined }

function VisitRow({ visit, lead, detail }: { visit: ScheduleVisit; lead: string; detail: string }) {
  const { t } = useTranslation()
  return (
    <li>
      <Link to={`/patients/${visit.patientId}`} className="flex min-h-11 items-center gap-3 rounded-lg py-2 hover:bg-surface-2">
        <span className="w-16 shrink-0 text-sm font-semibold tabular-nums">{lead}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{visit.patientName}</span>
          <span className="block truncate text-xs text-muted">{detail}</span>
        </span>
        <Badge tone={statusTone(visit.status)}>{t(`schedule.status.${visit.status}`)}</Badge>
      </Link>
    </li>
  )
}

const where = (v: ScheduleVisit) => [v.dentistName, v.chairName].filter(Boolean).join(' · ')

function ScheduleLink() {
  const { t } = useTranslation()
  return <Link to="/schedule" className="inline-flex min-h-11 items-center font-medium text-brand hover:underline">{t('home.openSchedule')}</Link>
}

/** Today's visits: the waiting room, the chairs and what is next (own visits for a user who has some today). */
export function TodayBlocks({ allowed, query, now, timeZone, userId }: Props & { userId: string | undefined }) {
  const { t } = useTranslation()
  if (!allowed) return <Card className="p-4"><EmptyLine text={t('home.noAccess')} hint={t('home.noAccessHint')} /></Card>
  const visits = query.data?.visits
  const own = !!visits?.some((v) => v.dentistId === userId)
  // With nobody in the clinic the two "now" blocks become one quiet line.
  const quiet = !!visits && waitingVisits(visits, now).length === 0 && inProgressVisits(visits).length === 0
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
      {quiet ? (
        <Card className="min-w-0 px-5 py-2 lg:col-span-3"><EmptyLine text={t('home.nothingNow')} action={<ScheduleLink />} /></Card>
      ) : (
        <>
          <Block title={t('home.waiting')} allowed={allowed} query={query}>
            {({ visits }) => {
              const list = waitingVisits(visits, now)
              const first = list[0]
              if (!first) return <EmptyLine text={t('home.nobodyWaiting')} />
              return (
                <>
                  <p className="text-sm">{t('home.waitingSummary', { total: list.length, minutes: waitedMinutes(first, now) })}</p>
                  <ul className="mt-1 divide-y divide-line">
                    {list.slice(0, 4).map((v) => <VisitRow key={v.id} visit={v} lead={t('home.minutes', { count: waitedMinutes(v, now) })} detail={where(v)} />)}
                  </ul>
                </>
              )
            }}
          </Block>
          <Block title={t('home.inProgress')} allowed={allowed} query={query}>
            {({ visits }) => {
              const list = inProgressVisits(visits)
              if (list.length === 0) return <EmptyLine text={t('home.nobodyInProgress')} />
              return <ul className="divide-y divide-line">{list.map((v) => <VisitRow key={v.id} visit={v} lead={timeIn(v.startsAt, timeZone)} detail={where(v)} />)}</ul>
            }}
          </Block>
        </>
      )}
      <Block title={own ? t('home.myNext') : t('home.next')} allowed={allowed} query={query} className={quiet ? 'lg:col-span-3' : undefined}>
        {({ visits }) => {
          const list = nextVisits(own ? visits.filter((v) => v.dentistId === userId) : visits, now).slice(0, 6)
          if (list.length === 0) return <EmptyLine text={t('dashboard.noUpcoming')} action={<ScheduleLink />} />
          return <ul className="divide-y divide-line">{list.map((v) => <VisitRow key={v.id} visit={v} lead={timeIn(v.startsAt, timeZone)} detail={where(v)} />)}</ul>
        }}
      </Block>
    </div>
  )
}

/** Numbers of the day: utilisation of the clinic and of each dentist. */
export function LoadBlocks({ allowed, query }: Pick<Props, 'allowed' | 'query'>) {
  const { t } = useTranslation()
  if (!allowed) return null
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-5">
      <Block title={t('home.utilization')} allowed={allowed} query={query} className="lg:col-span-2">
        {({ summary }) => summary.capacityMinutes === 0 ? <EmptyLine text={t('home.noCapacity')} hint={t('home.noCapacityHint')} /> : (
          <>
            <p className="text-4xl font-semibold tabular-nums">{summary.utilizationPercent}%</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, summary.utilizationPercent)}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted">{t('home.utilizationHint', { booked: summary.bookedMinutes, capacity: summary.capacityMinutes })}</p>
            <p className="mt-2 text-sm">{t('home.dayCounts', { total: summary.total, completed: summary.completed })}</p>
          </>
        )}
      </Block>
      <Block title={t('home.dentistLoad')} caption={t('home.dentistLoadHint')} allowed={allowed} query={query} className="lg:col-span-3">
        {({ dentists }) => dentists.length === 0 ? <EmptyLine text={t('home.noDentists')} hint={t('schedule.noDentists')} /> : (
          <ul className="space-y-3">
            {dentists.map((d) => (
              <li key={d.dentistId}>
                <div className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate">{d.name}</span><span className="tabular-nums text-muted">{d.utilizationPercent}%</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, d.utilizationPercent)}%` }} />
                </div>
                <p className="mt-0.5 text-xs text-muted">{t('home.loadMinutes', { booked: d.bookedMinutes, capacity: d.capacityMinutes })}</p>
              </li>
            ))}
          </ul>
        )}
      </Block>
    </div>
  )
}
