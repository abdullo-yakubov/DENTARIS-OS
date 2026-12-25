import { useTranslation } from 'react-i18next'
import { isPrimary, isUpper, toothClass, type SurfaceId } from '../teeth3d/anatomy'
import { Marker } from '../ToothMarker'
import type { ToothRecord } from './chartRecord'
import { SurfaceDiagram } from './SurfaceDiagram'

/** Compact strip of the selected tooth with the large surface diagram; a single hint line when nothing is selected. */
export function ToothInfo({ fdi, record, chosen, defs, editable, onZone }: {
  fdi: number | null; record: ToothRecord | undefined; chosen: string; defs: string; editable: boolean
  onZone: (fdi: number, surface: SurfaceId) => void
}) {
  const { t } = useTranslation()
  if (fdi === null) return <p className="t2d-noprint mt-3 text-center text-sm text-muted">{t('chart2d.hint')}</p>
  const active = record?.entries.filter((e) => !e.resolvedAt) ?? []
  return (
    <div className="t2d-info mt-3 flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface-2 p-3">
      <SurfaceDiagram fdi={fdi} record={record} chosen={chosen} defs={defs} detailed editable={editable} onZone={onZone} />
      <div className="min-w-40 flex-1 text-sm">
        <p className="font-semibold">{fdi} · {t(`teeth3d.classes.${toothClass(fdi)}`)}</p>
        <p className="text-xs text-muted">{t(isUpper(fdi) ? 'chart.upper' : 'chart.lower')}{isPrimary(fdi) && ` · ${t('chart.primary')}`}</p>
        {/* The list under the chart says when there is nothing recorded. */}
        {active.length > 0 && (
          <ul className="mt-2 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
            {active.map((e) => (
              <li key={e.id} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1">
                <Marker kind={e.kind} />
                <span>{t(`chart.kinds.${e.kind}`)}</span>
                <span className="font-medium break-all">{e.code}</span>
                {e.surfaces && <span className="text-muted">{e.surfaces}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
