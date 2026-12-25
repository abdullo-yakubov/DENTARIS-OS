import { useTranslation } from 'react-i18next'
import type { ToothEntryKind } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Marker } from '../ToothMarker'
import { KIND_ORDER, MARK } from '../toothMarks'
import { CONDITION_TYPES } from './conditions'
import { patternUrl } from './ToothFigure'

/** Legend with the number of entries in force; pressing a kind shows only it, pressing again shows all. */
export function KindLegend({ counts, filter, defs, onFilter }: {
  counts: Record<ToothEntryKind, number>; filter: ToothEntryKind | null; defs: string; onFilter: (kind: ToothEntryKind | null) => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <ul className="mt-3 flex flex-wrap justify-center gap-2 text-xs" aria-label={t('chart.legend')}>
        {KIND_ORDER.map((k) => (
          <li key={k}>
            <button type="button" aria-pressed={filter === k} onClick={() => onFilter(filter === k ? null : k)}
              className={cn('inline-flex min-h-11 items-center gap-1.5 rounded-md border px-2.5 hover:bg-surface-2 sm:min-h-8',
                filter === k ? 'border-brand bg-brand/10 font-semibold text-fg' : 'border-line text-muted')}>
              <svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true">
                <rect x="0.5" y="0.5" width="17" height="11" rx="2" fill={MARK[k].color} opacity="0.65" />
                <rect x="0.5" y="0.5" width="17" height="11" rx="2" fill={patternUrl(defs, k)}
                  className={k === 'PlannedProcedure' ? 't2d-rim t2d-planned' : 't2d-rim'} />
              </svg>
              <Marker kind={k} colored /> {t(`chart.kinds.${k}`)} <span className="tabular-nums">{counts[k]}</span>
            </button>
          </li>
        ))}
        {filter && (
          <li><button type="button" onClick={() => onFilter(null)} className="inline-flex min-h-11 items-center px-2 text-brand underline sm:min-h-8">{t('chart2d.showAll')}</button></li>
        )}
      </ul>
      <p className="mx-auto mt-2 max-w-2xl text-center text-[11px] text-muted">
        {t('chart2d.byCode', { list: CONDITION_TYPES.map((c) => t(`chart2d.codes.${c}`)).join('; ') })}
      </p>
    </>
  )
}
