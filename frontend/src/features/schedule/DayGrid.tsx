import { useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { P, useAuth } from '@/lib/auth'
import { cn } from '@/lib/utils'
import { cardHeight } from './cardLayout'
import { gridRange, overlapLanes, slotStarts } from './grid'
import type { VisitHandlers } from './handlers'
import { LoadBar } from './LoadBar'
import { isFreed, isMovable } from './status'
import { durationMinutes, minutesFrom, toHHMM, zonedParts } from './time'
import type { Load, ScheduleDay, Visit } from './types'
import { useDragMove } from './useDragMove'
import { VisitCard } from './VisitCard'
import { VisitDetails } from './VisitDetails'

export type ColumnKind = 'dentist' | 'chair'
export interface GridColumn { key: string; id: string | null; name: string; load: Load | null }

const PX_PER_MINUTE = 2
const NONE = 'none'

function buildColumns(day: ScheduleDay, kind: ColumnKind, dentistId: string, visits: Visit[], noChair: string): GridColumn[] {
  if (kind === 'chair') {
    const cols: GridColumn[] = day.chairs.map((c) => ({ key: c.chairId, id: c.chairId, name: c.name, load: c }))
    for (const v of visits) if (v.chairId && !cols.some((c) => c.id === v.chairId)) cols.push({ key: v.chairId, id: v.chairId, name: v.chairName ?? '—', load: null })
    if (!cols.length || visits.some((v) => !v.chairId)) cols.push({ key: NONE, id: null, name: noChair, load: null })
    return cols
  }
  const cols: GridColumn[] = day.dentists.filter((d) => !dentistId || d.dentistId === dentistId).map((d) => ({ key: d.dentistId, id: d.dentistId, name: d.name, load: d }))
  for (const v of visits) if (!cols.some((c) => c.id === v.dentistId)) cols.push({ key: v.dentistId, id: v.dentistId, name: v.dentistName, load: null })
  return cols
}

export interface GridDrop { visit: Visit; start: number; kind: ColumnKind; column: GridColumn }

export function DayGrid({ day, visits, kind, dentistId, timeZone, now, handlers, onEmptySlot, onDrop }: {
  day: ScheduleDay; visits: Visit[]; kind: ColumnKind; dentistId: string; timeZone: string; now: number; handlers: VisitHandlers
  onEmptySlot: (column: GridColumn, start: number) => void; onDrop: (drop: GridDrop) => void
}) {
  const { t } = useTranslation()
  const { can } = useAuth()
  const write = can(P.appointmentsWrite)
  const slot = Math.max(5, day.slotMinutes)

  // Cancelled and no-show visits do not occupy time; they are listed under the grid.
  const shown = visits.filter((v) => !isFreed(v.status))
  const columns = buildColumns(day, kind, dentistId, shown, t('planner.noChair'))
  const items = shown.map((v) => {
    const start = minutesFrom(day.date, v.startsAt, timeZone)
    return { id: v.id, visit: v, column: (kind === 'chair' ? v.chairId ?? NONE : v.dentistId), start, end: start + durationMinutes(v.startsAt, v.endsAt) }
  })
  const work = { start: minutesFrom(day.date, day.dayStart, timeZone), end: minutesFrom(day.date, day.dayEnd, timeZone) }
  const range = gridRange(work, items, slot)
  const slots = slotStarts(range, slot)
  const height = (range.end - range.start) * PX_PER_MINUTE
  const top = (minutes: number) => (minutes - range.start) * PX_PER_MINUTE

  const nowParts = zonedParts(now, timeZone)
  const nowLine = nowParts.date === day.date && nowParts.minutes >= range.start && nowParts.minutes <= range.end ? nowParts.minutes : null

  const { drag, columnRef, handlers: dragHandlers } = useDragMove({
    range, slot, pxPerMinute: PX_PER_MINUTE,
    onDrop: (id, key, start) => {
      const item = items.find((i) => i.id === id)
      const column = columns.find((c) => c.key === key)
      if (item && column) onDrop({ visit: item.visit, start, kind, column })
    },
  })
  const [details, setDetails] = useState<string | null>(null)
  const opened = details ? shown.find((v) => v.id === details) : undefined
  // One tab stop per column; arrows move between slots.
  const focusRef = useRef(new Map<string, HTMLButtonElement>())
  const onSlotKey = (e: KeyboardEvent, key: string, index: number) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    focusRef.current.get(`${key}:${index + step}`)?.focus()
  }

  if (!columns.length) return <p className="rounded-card border border-line bg-surface p-6 text-sm text-muted">{t('schedule.noDentists')}</p>

  return (
    <div className="max-h-[70vh] overflow-auto rounded-card border border-line bg-surface">
      <div className="grid min-w-fit" style={{ gridTemplateColumns: `3.5rem repeat(${columns.length}, minmax(12rem, 1fr))` }}>
        <div className="sticky left-0 top-0 z-30 border-b border-r border-line bg-surface" />
        {columns.map((c) => (
          <div key={c.key} className="sticky top-0 z-20 border-b border-r border-line bg-surface px-2 py-2 text-sm font-semibold">
            <span className="block truncate">{c.name}</span>
            {c.load && <LoadBar load={c.load} name={c.name} />}
          </div>
        ))}
        <div className="sticky left-0 z-10 border-r border-line bg-surface" style={{ height }} aria-hidden>
          {slots.map((m) => <div key={m} className="pr-1 text-right text-xs tabular-nums text-muted" style={{ height: slot * PX_PER_MINUTE }}>{toHHMM(m)}</div>)}
          {nowLine !== null && <div className="schedule-now-label" style={{ top: top(nowLine) }}>{toHHMM(nowLine)}</div>}
        </div>
        {columns.map((c) => {
          const own = items.filter((i) => i.column === c.key)
          const lanes = overlapLanes(own)
          return (
            <div key={c.key} ref={columnRef(c.key)} role="group" aria-label={c.name} className="relative border-r border-line" style={{ height }}>
              {slots.map((m, index) => {
                const off = m < work.start || m >= work.end
                const label = `${c.name}, ${toHHMM(m)}`
                return write ? (
                  <button key={m} type="button" tabIndex={index === 0 ? 0 : -1} aria-label={`${t('planner.bookAt')}: ${label}`}
                    ref={(el) => { if (el) focusRef.current.set(`${c.key}:${index}`, el); else focusRef.current.delete(`${c.key}:${index}`) }}
                    onKeyDown={(e) => onSlotKey(e, c.key, index)} onClick={() => onEmptySlot(c, m)}
                    className={cn('block w-full border-b border-line/60 hover:bg-brand/10', off && 'bg-surface-2')} style={{ height: slot * PX_PER_MINUTE }} />
                ) : <div key={m} className={cn('border-b border-line/60', off && 'bg-surface-2')} style={{ height: slot * PX_PER_MINUTE }} />
              })}
              {own.map((i) => {
                const v = i.visit
                const { lane, lanes: count } = lanes.get(i.id)!
                const movable = write && isMovable(v.status) && handlers.busyId !== v.id
                const size = cardHeight(i.end - i.start, PX_PER_MINUTE)
                return (
                  <VisitCard key={i.id} visit={v} start={i.start} end={i.end} height={size} lanes={count} now={now} canWrite={write} movable={movable}
                    handlers={handlers} onOpen={() => setDetails(v.id)} dragProps={dragHandlers(i, movable)} dimmed={drag?.id === i.id}
                    style={{ top: top(i.start), height: size, left: `${(lane / count) * 100}%`, width: `${100 / count}%` }} />
                )
              })}
              {drag?.column === c.key && (
                <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 rounded-lg border-2 border-dashed border-accent bg-accent/10 p-1 text-xs font-semibold tabular-nums"
                  style={{ top: top(drag.start), height: (drag.end - drag.start) * PX_PER_MINUTE }}>{toHHMM(drag.start)}–{toHHMM(drag.end)}</div>
              )}
              {nowLine !== null && <div className="schedule-now" style={{ top: top(nowLine) }} aria-hidden />}
            </div>
          )
        })}
      </div>
      {opened && <VisitDetails visit={opened} timeZone={timeZone} now={now} canWrite={write} handlers={handlers} onClose={() => setDetails(null)} />}
    </div>
  )
}
