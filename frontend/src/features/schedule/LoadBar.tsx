import { useTranslation } from 'react-i18next'
import type { Load } from './types'

/** Thin load bar with the percentage and the minutes it is calculated from. */
export function LoadBar({ load, name }: { load: Load; name: string }) {
  const { t } = useTranslation()
  const hint = t('planner.loadHint', { booked: load.bookedMinutes, capacity: load.capacityMinutes })
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-xs font-normal text-muted" title={hint}>
      <span role="meter" aria-label={`${name}: ${hint}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(load.utilizationPercent, 100)}
        className="h-1.5 min-w-10 flex-1 overflow-hidden rounded-full bg-surface-2">
        <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.min(load.utilizationPercent, 100)}%` }} />
      </span>
      <span className="tabular-nums">{load.utilizationPercent}%</span>
      <span className="w-full truncate tabular-nums">{hint}</span>
    </span>
  )
}
