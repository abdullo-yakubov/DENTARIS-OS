import { memo, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { isPosterior, parseSurfaces, type SurfaceId } from '../teeth3d/anatomy'
import { MARK } from '../toothMarks'
import type { ToothRecord } from './chartRecord'
import { occlusalShape, occlusalTransform, surfaceLetter, zonesOf } from './occlusal'
import { patternUrl } from './ToothFigure'

/**
 * Occlusal (incisal) view divided into the five surfaces. A recorded surface has the colour, texture and letter of its mark.
 * `detailed` is the large variant: surface letters, and zones that are reachable by keyboard.
 */
export const SurfaceDiagram = memo(function SurfaceDiagram({ fdi, record, chosen, defs, detailed, editable, onZone }: {
  fdi: number; record: ToothRecord | undefined; chosen: string; defs: string
  detailed?: boolean; editable: boolean; onZone: (fdi: number, surface: SurfaceId) => void
}) {
  const { t } = useTranslation()
  const clip = `t2o${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const shape = occlusalShape(fdi), turn = occlusalTransform(fdi), zones = zonesOf(fdi)
  const picked = parseSurfaces(chosen)
  const exposed = detailed && editable
  const conditions = record?.conditions ?? []
  const gone = conditions.some((c) => c.type === 'missing')
  const nameOf = (s: SurfaceId) => s === 'O' && !isPosterior(fdi) ? t('chart2d.incisal') : t(`teeth3d.surfaceNames.${s}`)
  return (
    <svg viewBox="0 0 40 40" className={cn('t2d-diagram shrink-0', detailed ? 'h-32 w-32' : 'h-auto w-full')}
      role={exposed ? 'group' : detailed ? 'img' : undefined} aria-hidden={detailed ? undefined : true}
      aria-label={detailed ? t('chart2d.diagramOf', { tooth: fdi }) : undefined}>
      <clipPath id={clip}><path d={shape.outline} transform={turn} /></clipPath>
      <path d={shape.outline} transform={turn} fill={gone ? 'none' : `url(#${defs}-table)`} />
      <g clipPath={`url(#${clip})`}>
        {zones.map((zone) => {
          const mark = record?.surfaces[zone.surface]
          const name = nameOf(zone.surface)
          const label = mark ? `${name}: ${t(`chart.kinds.${mark.kind}`)}${mark.resolved ? ` (${t('chart2d.resolved')})` : ''}` : name
          return (
            <g key={zone.side}>
              <path d={zone.d} className="t2d-zone" data-surface={zone.surface}
                role={exposed ? 'button' : undefined} tabIndex={exposed ? 0 : undefined}
                aria-pressed={exposed ? picked.includes(zone.surface) : undefined} aria-label={exposed ? label : undefined}
                onClick={() => onZone(fdi, zone.surface)}
                onKeyDown={exposed ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onZone(fdi, zone.surface) } } : undefined}>
                <title>{label}</title>
              </path>
              {mark && (
                <g className="t2d-fill" opacity={mark.resolved ? 0.3 : 1}>
                  <path d={zone.d} fill={MARK[mark.kind].color} opacity="0.65" />
                  <path d={zone.d} fill={patternUrl(defs, mark.kind)} />
                  {mark.kind === 'PlannedProcedure' && <path d={zone.d} className="t2d-planned-zone" />}
                </g>
              )}
            </g>
          )
        })}
        {zones.filter((z) => picked.includes(z.surface)).map((z) => <path key={z.side} d={z.d} className="t2d-picked" />)}
      </g>
      <path d={shape.detail} transform={turn} className="t2d-groove" />
      <path d={shape.outline} transform={turn} className={gone ? 't2d-ghost' : 't2d-rim-outline'} />
      {conditions.map((c) => (
        <g key={`${c.type}-${c.planned}`} className="pointer-events-none">
          {(c.type === 'caries' || c.type === 'filling') && zones.filter((z) => c.surfaces.includes(z.surface)).map((z) => c.type === 'caries'
            ? <circle key={z.side} cx={z.x} cy={z.y} r="3.2" className="t2d-caries" />
            : <rect key={z.side} x={z.x - 3.5} y={z.y - 3.5} width="7" height="7" rx="2.5" className={c.planned ? 't2d-filling t2d-planned' : 't2d-filling'} />)}
          {c.type === 'crown' && <path d={shape.outline} transform="translate(20 20) scale(0.86) translate(-20 -20)" className={c.planned ? 't2d-cap-planned' : 't2d-cap'} />}
          {c.type === 'implant' && <circle cx="20" cy="20" r="6" className={c.planned ? 't2d-implant-planned' : 't2d-implant'} />}
          {c.type === 'rootCanal' && <circle cx="20" cy="20" r="3" className={c.planned ? 't2d-canal t2d-planned' : 't2d-canal'} />}
          {c.type === 'extraction' && <path d="M8 8L32 32M32 8L8 32" className="t2d-extraction" />}
        </g>
      ))}
      {zones.map((z) => {
        const mark = record?.surfaces[z.surface]
        if (detailed) return <text key={z.side} x={z.x} y={z.y} className="t2d-letter" fontSize="4.6">{surfaceLetter(fdi, z.surface)}{mark ? `·${MARK[mark.kind].letter}` : ''}</text>
        return mark ? <text key={z.side} x={z.x} y={z.y} className="t2d-letter" fontSize="7.5" opacity={mark.resolved ? 0.55 : 1}>{MARK[mark.kind].letter}</text> : null
      })}
    </svg>
  )
})
