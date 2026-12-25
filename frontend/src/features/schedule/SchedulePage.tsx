import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { ErrorState, Skeleton } from '@/components/ui/primitives'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { ClinicSettings } from '@/lib/types'
import { CancelDialog } from './CancelDialog'
import { CandidatesDialog } from './CandidatesDialog'
import { DayGrid, type ColumnKind, type GridColumn, type GridDrop } from './DayGrid'
import { FlowBoard } from './FlowBoard'
import { FreedSlots } from './FreedSlots'
import type { VisitHandlers } from './handlers'
import { ListView } from './ListView'
import { LoadStrip } from './LoadStrip'
import { useClinic, useDentists, useMoveMutation, useNow, useScheduleDay, useStatusMutation } from './queries'
import { ScheduleHeader, type View } from './ScheduleHeader'
import { durationMinutes, parseHHMM, toHHMM, todayKey, zonedToUtc } from './time'
import type { OpenSlot, Visit } from './types'
import { VisitDialog, type VisitDraft } from './VisitDialog'
import './schedule.css'

export function SchedulePage() {
  const { t } = useTranslation()
  const clinic = useClinic()
  if (clinic.isError) return <ErrorState message={errorMessage(clinic.error, t)} onRetry={() => void clinic.refetch()} />
  if (!clinic.data) return <Skeleton className="h-96" />
  return <Schedule clinic={clinic.data} timeZone={clinic.timeZone} unknownZone={clinic.unknownZone} />
}

type Dialog = { visit: Visit; draft?: never } | { visit?: never; draft: VisitDraft }

function Schedule({ clinic, timeZone, unknownZone }: { clinic: ClinicSettings; timeZone: string; unknownZone: boolean }) {
  const { t } = useTranslation()
  const { can } = useAuth()
  const write = can(P.appointmentsWrite)
  const [params, setParams] = useSearchParams()
  const now = useNow()
  const today = todayKey(timeZone, now)
  const [date, setDate] = useState(() => todayKey(timeZone))
  const [dentistId, setDentistId] = useState('')
  const [view, setView] = useState<View>(() => (window.matchMedia?.('(max-width: 767px)').matches ? 'list' : 'day'))
  const [columns, setColumns] = useState<ColumnKind>('dentist')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [cancelling, setCancelling] = useState<Visit | null>(null)
  const [offering, setOffering] = useState<OpenSlot | null>(null)

  const dentists = useDentists()
  const day = useScheduleDay(date)
  const status = useStatusMutation()
  const move = useMoveMutation()

  const draft = (values: Partial<VisitDraft> = {}): VisitDraft =>
    ({ date, time: clinic.workdayStart.slice(0, 5), dentistId, chairId: '', patientId: '', ...values })
  // `?new=1&patient=` links from the dashboard and the patient card open the dialog.
  const fromUrl = params.get('new') === '1' && write
  const open: Dialog | null = dialog ?? (fromUrl ? { draft: draft({ patientId: params.get('patient') ?? '' }) } : null)
  const closeDialog = () => { setDialog(null); if (params.has('new')) setParams({}, { replace: true }) }

  const handlers: VisitHandlers = {
    busyId: status.isPending ? status.variables.id : move.isPending ? move.variables.id : null,
    setStatus: (v, s) => status.mutate({ id: v.id, status: s }),
    move: (v) => setDialog({ visit: v }),
    cancel: setCancelling,
  }
  const onEmptySlot = (column: GridColumn, start: number) =>
    setDialog({ draft: draft({ time: toHHMM(start), ...(columns === 'chair' ? { chairId: column.id ?? '' } : { dentistId: column.id ?? '' }) }) })
  const onDrop = ({ visit, start, kind, column }: GridDrop) => move.mutate({
    id: visit.id, fromDate: date, toDate: date, startsAt: zonedToUtc(date, start, timeZone), durationMinutes: durationMinutes(visit.startsAt, visit.endsAt),
    dentistId: kind === 'dentist' && column.id ? column.id : visit.dentistId,
    dentistName: kind === 'dentist' ? column.name : visit.dentistName,
    chairId: kind === 'chair' ? column.id : visit.chairId,
    chairName: kind === 'chair' ? (column.id ? column.name : null) : visit.chairName,
  })

  const visits = (day.data?.visits ?? []).filter((v) => !dentistId || v.dentistId === dentistId)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
  const slotMinutes = day.data?.slotMinutes ?? clinic.slotMinutes

  return (
    <div>
      <ScheduleHeader date={date} today={today} onDate={setDate} dentists={dentists.data ?? []} dentistId={dentistId} onDentist={setDentistId}
        view={view} onView={setView} columns={columns} onColumns={setColumns}
        onNew={write ? () => setDialog({ draft: draft({ time: toHHMM(parseHHMM(clinic.workdayStart)) }) }) : null} />
      {unknownZone && <p role="alert" className="mb-3 rounded-lg bg-warning/10 p-3 text-sm text-warning">{t('planner.unknownZone', { zone: clinic.timeZoneId })}</p>}

      {day.isError && !day.data ? <ErrorState message={errorMessage(day.error, t)} onRetry={() => void day.refetch()} />
        : !day.data ? <div className="space-y-3" aria-busy><Skeleton className="h-24" /><Skeleton className="h-96" /></div> : (
          <>
            {day.isError && <p role="alert" className="mb-3 rounded-lg bg-warning/10 p-3 text-sm text-warning">{t('planner.stale')}</p>}
            <LoadStrip day={day.data} dentistId={dentistId} showBars={view !== 'day' || columns === 'chair'} />
            {view === 'day' && (
              <div className="print:hidden">
                <DayGrid day={day.data} visits={visits} kind={columns} dentistId={dentistId} timeZone={timeZone} now={now} handlers={handlers} onEmptySlot={onEmptySlot} onDrop={onDrop} />
                <FreedSlots visits={visits} timeZone={timeZone} now={now} canBook={write} onCandidates={setOffering} />
              </div>
            )}
            {view === 'flow' && <div className="print:hidden"><FlowBoard visits={visits} timeZone={timeZone} now={now} handlers={handlers} /></div>}
            {/* The list is also what gets printed, whichever view is open. */}
            <div className={view === 'list' ? undefined : 'hidden print:block'}><ListView visits={visits} timeZone={timeZone} now={now} handlers={handlers} /></div>
            {view === 'list' && <FreedSlots visits={visits} timeZone={timeZone} now={now} canBook={write} onCandidates={setOffering} />}
          </>
        )}

      {open && (
        <VisitDialog visit={open.visit ?? null} draft={open.draft ?? draft()} dentists={dentists.data ?? []} chairs={day.data?.chairs ?? []}
          slotMinutes={slotMinutes} timeZone={timeZone} shownDate={date} moving={move.isPending}
          onMove={(input, callbacks) => move.mutate(input, callbacks)}
          onCandidates={(slot) => { closeDialog(); setOffering(slot) }} onClose={closeDialog} />
      )}
      {cancelling && (
        <CancelDialog visit={cancelling} onClose={() => setCancelling(null)} onCancelled={(v) => {
          setCancelling(null)
          if (Date.parse(v.startsAt) > Date.now()) setOffering({ dentistId: v.dentistId, startsAt: v.startsAt, durationMinutes: durationMinutes(v.startsAt, v.endsAt), chairId: v.chairId })
        }} />
      )}
      {offering && <CandidatesDialog slot={offering} timeZone={timeZone} onClose={() => setOffering(null)} />}
    </div>
  )
}
