import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { isUpper, toothClass, type SurfaceId } from '../teeth3d/anatomy'
import type { ToothRecord } from './chartRecord'
import { SurfaceDiagram } from './SurfaceDiagram'
import { ToothFigure } from './ToothFigure'

export interface ToothHandlers {
  select: (fdi: number) => void
  zone: (fdi: number, surface: SurfaceId) => void
  key: (fdi: number, key: string) => boolean
}

/** One tooth: the roving-focus button and, towards the bite, its surface diagram (a pointer shortcut). */
export const ToothColumn = memo(function ToothColumn({ fdi, record, selected, focusable, dimmed, chosen, defs, editable, on }: {
  fdi: number; record: ToothRecord | undefined; selected: boolean; focusable: boolean; dimmed: boolean
  chosen: string; defs: string; editable: boolean; on: ToothHandlers
}) {
  const { t } = useTranslation()
  const upper = isUpper(fdi)
  const label = [
    `${t('chart.tooth')} ${fdi}`,
    t(`teeth3d.classes.${toothClass(fdi)}`),
    ...(record?.kinds.filter((k) => !k.resolved).map((k) => t(`chart.kinds.${k.kind}`)) ?? []),
    ...(record?.conditions.map((c) => t(`chart2d.conditions.${c.type}`) + (c.planned ? ` (${t('chart2d.planned')})` : '')) ?? []),
  ].join(', ')
  return (
    <div className={cn('t2d-column flex min-w-0 flex-col items-stretch rounded-lg border border-transparent', !upper && 'flex-col-reverse',
      selected && 't2d-selected', dimmed && 't2d-dimmed')}>
      <button type="button" data-tooth={fdi} tabIndex={focusable ? 0 : -1} aria-pressed={selected} aria-label={label} title={label}
        onClick={() => on.select(fdi)}
        onKeyDown={(e) => { if (on.key(fdi, e.key)) e.preventDefault() }}
        className={cn('flex min-h-11 w-full flex-col items-center rounded-lg text-fg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
          !upper && 'flex-col-reverse')}>
        <span className={cn('rounded-full px-1 text-xs font-semibold tabular-nums @2xl:text-[13px]', selected ? 'bg-brand text-brand-fg' : 'text-muted')}>{fdi}</span>
        <ToothFigure fdi={fdi} defs={defs} record={record} />
      </button>
      <div className="px-px py-1">
        <SurfaceDiagram fdi={fdi} record={record} chosen={chosen} defs={defs} editable={editable} onZone={on.zone} />
      </div>
    </div>
  )
})
