import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ToothEntry, ToothEntryKind } from '@/lib/types'
import { cn } from '@/lib/utils'
import { isPrimary } from './teeth3d/anatomy'
import { toggleSurface } from './teeth3d/record'
import { chartRecords, kindCounts } from './teeth2d/chartRecord'
import { KindLegend } from './teeth2d/KindLegend'
import { neighbourTooth, ROWS, type Dentition } from './teeth2d/orientation'
import { ToothColumn, type ToothHandlers } from './teeth2d/ToothColumn'
import { ToothDefs } from './teeth2d/ToothFigure'
import { ToothInfo } from './teeth2d/ToothInfo'
import './teeth2d/teeth2d.css'

export { ROWS }
export type { Dentition }

export function Odontogram({ entries, selected, onSelect, dentition, surfaces, onSurfaces }: {
  entries: ToothEntry[]; selected: number | null; onSelect: (n: number) => void; dentition: Dentition
  /** Surfaces picked for the new entry of the selected tooth, e.g. "MO". */
  surfaces: string
  /** Absent when the user may not write: zones then only select the tooth. */
  onSurfaces?: ((text: string) => void) | undefined
}) {
  const { t } = useTranslation()
  const grid = useRef<HTMLDivElement>(null)
  const defs = `t2d${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const [filter, setFilter] = useState<ToothEntryKind | null>(null)

  const rows = ROWS[dentition]
  const all = [...rows.upper, ...rows.lower]
  const current = selected !== null && all.includes(selected) ? selected : null
  const focusable = current ?? rows.upper[0]!
  const records = useMemo(() => chartRecords(entries, filter), [entries, filter])
  // The details strip lists every entry of the tooth, whatever the filter.
  const full = useMemo(() => chartRecords(entries), [entries])

  // Handlers stay the same object, so that memoised teeth do not re-render when the parent does.
  const latest = useRef({ selected, surfaces, onSelect, onSurfaces, rows })
  useLayoutEffect(() => { latest.current = { selected, surfaces, onSelect, onSurfaces, rows } })
  const [on] = useState<ToothHandlers>(() => ({
    select: (fdi) => latest.current.onSelect(fdi),
    zone: (fdi, surface) => {
      const now = latest.current
      // Selecting first: the parent clears the surfaces of the previous tooth.
      if (fdi !== now.selected) now.onSelect(fdi)
      now.onSurfaces?.(toggleSurface(fdi === now.selected ? now.surfaces : '', surface))
    },
    key: (from, key) => {
      const target = neighbourTooth(latest.current.rows, from, key)
      if (target === undefined) return false
      grid.current?.querySelector<HTMLButtonElement>(`[data-tooth="${target}"]`)?.focus()
      return true
    },
  }))

  const editable = !!onSurfaces
  /** Narrow cards stack the two halves of an arch, so no row is ever cut or scrolled. */
  const renderArch = (row: number[], upper: boolean) => {
    const half = row.length / 2
    return (
      <div role="group" aria-label={t(upper ? 'chart.upper' : 'chart.lower')} className="grid grid-cols-1 gap-y-2 @2xl:grid-cols-2">
        {[row.slice(0, half), row.slice(half)].map((teeth, side) => {
          const quadrant = Math.floor(teeth[0]! / 10)
          const label = (
            <p className={cn('px-1 py-0.5 text-center text-[11px] font-medium text-muted', side === 0 ? '@2xl:text-left' : '@2xl:text-right')}>
              {t('chart2d.quadrant', { number: quadrant })} · {t(side === 0 ? 'chart2d.patientRight' : 'chart2d.patientLeft')}
            </p>
          )
          return (
            <div key={quadrant} className={cn('t2d-quadrant min-w-0', side === 1 ? '@2xl:border-l-2 @2xl:border-dashed @2xl:border-brand/60 @2xl:pl-1' : '@2xl:pr-1')}>
              {upper && label}
              <div className={cn('mx-auto grid', side === 0 ? '@2xl:mr-0' : '@2xl:ml-0')}
                style={{ gridTemplateColumns: `repeat(${half}, minmax(0, 1fr))`, maxWidth: `${half * 5.5}rem` }}>
                {teeth.map((n) => (
                  <ToothColumn key={n} fdi={n} record={records.get(n)} selected={current === n} focusable={focusable === n}
                    dimmed={filter !== null && !records.get(n)?.kinds.length} chosen={current === n ? surfaces : ''}
                    defs={defs} editable={editable} on={on} />
                ))}
              </div>
              {!upper && label}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div ref={grid} className="t2d @container py-2" data-dentition={all.some(isPrimary) ? 'primary' : 'permanent'}>
      <ToothDefs id={defs} />
      <p className="sr-only">{t('chart2d.midline')}</p>
      {renderArch(rows.upper, true)}
      <div className="my-2 h-px bg-line" aria-hidden="true" />
      {renderArch(rows.lower, false)}
      <KindLegend counts={kindCounts(entries, all)} filter={filter} defs={defs} onFilter={setFilter} />
      <ToothInfo fdi={current} record={current === null ? undefined : full.get(current)}
        chosen={current === null ? '' : surfaces} defs={defs} editable={editable} onZone={on.zone} />
    </div>
  )
}
