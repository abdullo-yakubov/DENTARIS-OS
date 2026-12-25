import { memo, useId } from 'react'
import type { ToothEntryKind } from '@/lib/types'
import { isLeft, isUpper, type SurfaceId } from '../teeth3d/anatomy'
import { Shape } from '../ToothMarker'
import { KIND_ORDER, MARK } from '../toothMarks'
import type { ToothRecord } from './chartRecord'
import type { Condition, ConditionType } from './conditions'
import { shapeOf } from './orientation'
import { SHAPES, type ToothPaths } from './shapes'

/** Texture of each kind, so that kinds differ without colour. */
const TEXTURE: Record<ToothEntryKind, string> = {
  Finding: 'M2 2h0.01M5 5h0.01',
  Diagnosis: 'M-1 1L1 -1M0 6L6 0M5 7L7 5',
  ExistingRestoration: 'M0 3H6M3 0V6',
  PlannedProcedure: 'M3 0V3',
  CompletedProcedure: 'M0 3L2 5L6 1',
}

export const patternUrl = (defs: string, kind: ToothEntryKind) => `url(#${defs}-p-${kind})`

/** Gradients and textures shared by every tooth of one chart. */
export function ToothDefs({ id }: { id: string }) {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-enamel`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" className="t2d-enamel-edge" />
          <stop offset="0.36" className="t2d-enamel-light" />
          <stop offset="0.72" className="t2d-enamel-mid" />
          <stop offset="1" className="t2d-enamel-edge" />
        </linearGradient>
        <linearGradient id={`${id}-dentine`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" className="t2d-dentine-edge" />
          <stop offset="0.4" className="t2d-dentine-light" />
          <stop offset="1" className="t2d-dentine-edge" />
        </linearGradient>
        <radialGradient id={`${id}-table`} cx="0.42" cy="0.38" r="0.68">
          <stop offset="0" className="t2d-enamel-light" />
          <stop offset="0.6" className="t2d-enamel-mid" />
          <stop offset="1" className="t2d-enamel-edge" />
        </radialGradient>
        <linearGradient id={`${id}-gum`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="t2d-gum-far" />
          <stop offset="1" className="t2d-gum-near" />
        </linearGradient>
        {KIND_ORDER.map((kind) => (
          <pattern key={kind} id={`${id}-p-${kind}`} width="6" height="6" patternUnits="userSpaceOnUse">
            <path d={TEXTURE[kind]} className={kind === 'Finding' ? 't2d-texture t2d-dots' : 't2d-texture'} />
          </pattern>
        ))}
      </defs>
    </svg>
  )
}

/** Regions of the crown seen from the buccal side, in template coordinates (mesial towards +x). */
function region(surface: SurfaceId, [x0, x1]: ToothPaths['span']) {
  const w = x1 - x0, mid = x0 + w / 2
  switch (surface) {
    case 'M': return { cx: x1 - w * 0.13, cy: 55, rx: w * 0.2, ry: 11 }
    case 'D': return { cx: x0 + w * 0.13, cy: 55, rx: w * 0.2, ry: 11 }
    case 'O': return { cx: mid, cy: 67, rx: w * 0.55, ry: 6 }
    case 'B': return { cx: mid, cy: 55.5, rx: w * 0.24, ry: 6.5 }
    // Lingual is behind the crown: drawn near the neck with a dotted rim.
    case 'L': return { cx: mid, cy: 47.5, rx: w * 0.24, ry: 3.6 }
  }
}

const lesion = (cx: number, cy: number) =>
  `M${cx - 3} ${cy - 0.5}Q${cx - 2.6} ${cy - 3.2} ${cx} ${cy - 2.4}Q${cx + 3.4} ${cy - 3} ${cx + 2.8} ${cy}Q${cx + 3.2} ${cy + 3} ${cx} ${cy + 2.6}Q${cx - 3.4} ${cy + 3} ${cx - 3} ${cy - 0.5}Z`

const SCREW = 'M14.5 44L16.5 17Q20 13 23.5 17L25.5 44Z'
const THREADS = 'M14.6 39L25.4 37M15 33.5L25 31.5M15.4 28L24.6 26M15.8 22.5L24.2 20.5'

/**
 * Buccal view of one tooth: roots up in the upper jaw, down in the lower, mirrored for the patient's left.
 * Draws only what the record states.
 */
export const ToothFigure = memo(function ToothFigure({ fdi, defs, record }: { fdi: number; defs: string; record: ToothRecord | undefined }) {
  const clip = `t2c${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const { template, sx, sy } = shapeOf(fdi)
  const p = SHAPES[template]
  const upper = isUpper(fdi)
  const jaw = upper ? '' : 'translate(0 72) scale(1 -1)'
  const side = isLeft(fdi) ? 'translate(40 0) scale(-1 1)' : ''
  const scale = `translate(20 44) scale(${sx} ${sy}) translate(-20 -44)`
  const dentine = `url(#${defs}-dentine)`
  const has = (type: ConditionType, planned: boolean) => record?.conditions.some((c) => c.type === type && c.planned === planned)
  const implant = has('implant', false), missing = has('missing', false), cap = has('crown', false)
  const ghostCrown = missing || (implant && !cap)
  const onSurfaces = (c: Condition) => c.surfaces.map((s) => ({ s, ...region(s, p.span) }))
  const badges = record?.kinds ?? []
  return (
    <svg viewBox="0 0 40 72" aria-hidden="true" focusable="false" className="t2d-tooth h-auto w-full">
      <g transform={jaw}>
        <g transform={`${side} ${scale}`}>
          {!missing && !implant && (
            <>
              {p.back && <path d={p.back} fill={dentine} className="t2d-outline t2d-back" />}
              <path d={p.root} fill={dentine} className="t2d-outline" />
            </>
          )}
          {(missing || implant) && <path d={p.root} className="t2d-ghost" />}
        </g>
        {!missing && <path d="M-1 46C7 46 11 40 20 40S33 46 41 46V31H-1Z" fill={`url(#${defs}-gum)`} />}
        <g transform={`${side} ${scale}`}>
          <clipPath id={clip}><path d={p.crown} /></clipPath>
          {ghostCrown ? <path d={p.crown} className="t2d-ghost" /> : (
            <>
              <path d={p.crown} transform="translate(1.1 1.2)" className="t2d-shadow" />
              <path d={p.crown} fill={`url(#${defs}-enamel)`} className="t2d-outline" />
              <path d={p.neck} className="t2d-neck" />
              <path d={p.detail} className="t2d-groove" />
              <ellipse cx={p.span[0] + (p.span[1] - p.span[0]) * 0.33} cy="53" rx={(p.span[1] - p.span[0]) * 0.08} ry="6.5" className="t2d-gloss" />
            </>
          )}
          {implant && <><path d={SCREW} className="t2d-implant" /><path d={THREADS} className="t2d-thread" /></>}
          {has('rootCanal', false) && <path d={p.canals} className="t2d-canal" />}
          {cap && <path d={p.crown} className="t2d-cap" />}
          {record && Object.entries(record.surfaces).map(([key, mark]) => {
            const s = key as SurfaceId, r = region(s, p.span)
            return (
              <g key={s} clipPath={`url(#${clip})`} opacity={mark.resolved ? 0.3 : 1}>
                <ellipse {...r} fill={MARK[mark.kind].color} className="t2d-patch" />
                <ellipse {...r} fill={patternUrl(defs, mark.kind)}
                  className={mark.kind === 'PlannedProcedure' ? 't2d-rim t2d-planned' : s === 'L' ? 't2d-rim t2d-behind' : 't2d-rim'} />
              </g>
            )
          })}
          {record?.conditions.filter((c) => c.type === 'caries' || c.type === 'filling').map((c) => (
            <g key={`${c.type}-${c.planned}`}>
              {onSurfaces(c).map((r) => c.type === 'caries'
                ? <path key={r.s} d={lesion(r.cx, r.cy)} className="t2d-caries" />
                : <rect key={r.s} x={r.cx - 3} y={r.cy - 3} width="6" height="6" rx="2" className={c.planned ? 't2d-filling t2d-planned' : 't2d-filling'} />)}
            </g>
          ))}
          {has('crown', true) && <path d={p.crown} className="t2d-cap-planned" />}
          {has('implant', true) && <><path d={SCREW} className="t2d-implant-planned" /><path d={THREADS} className="t2d-implant-planned" /></>}
          {has('rootCanal', true) && <path d={p.canals} className="t2d-canal t2d-planned" />}
        </g>
      </g>
      {has('extraction', true) && <path d="M8 16L32 56M32 16L8 56" transform={upper ? 'translate(0 4)' : ''} className="t2d-extraction" />}
      {badges.map((mark, i) => {
        const x = 20 + (i - (badges.length - 1) / 2) * 7.9, y = upper ? 5 : 67
        return (
          <g key={mark.kind} opacity={mark.resolved ? 0.4 : 1}>
            <circle cx={x} cy={y} r="4.1" className="t2d-badge-back" />
            <g transform={`translate(${x - 4} ${y - 4}) scale(0.667)`} style={{ color: MARK[mark.kind].color }}><Shape shape={MARK[mark.kind].shape} /></g>
            <text x={x} y={y} className="t2d-letter" fontSize="5">{MARK[mark.kind].letter}</text>
          </g>
        )
      })}
    </svg>
  )
})
