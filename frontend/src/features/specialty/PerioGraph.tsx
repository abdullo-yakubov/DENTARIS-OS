import { useId, type ReactNode } from 'react'
import { displaySites, type Chart, type Surface } from './perioMath'

const TOOTH = 84
const SITE = 28
const MM = 5
const HEIGHT = 110
/** Drawing range in millimetres from the cemento-enamel junction: coronal is negative. */
const clamp = (mm: number) => Math.max(-5, Math.min(15, mm))

interface Point { x: number; margin: number; base: number; depth: number; bleeding: boolean; suppuration: boolean }

/** Gingival margin (solid) and pocket base (dashed) of one surface of one arch. */
export function PerioGraph({ chart, arch, surface, rootsUp, label }: {
  chart: Chart
  arch: number[]
  surface: Surface
  rootsUp: boolean
  label: string
}) {
  const hatch = useId()
  const width = arch.length * TOOTH
  const cej = rootsUp ? HEIGHT - 30 : 30
  const y = (mm: number) => cej + (rootsUp ? -1 : 1) * clamp(mm) * MM

  // The line breaks wherever a site is not probed.
  const segments: Point[][] = []
  let run: Point[] = []
  const flush = () => {
    if (run.length) segments.push(run)
    run = []
  }
  arch.forEach((n, i) => {
    const tooth = chart[n]
    displaySites(n, surface).forEach((s, k) => {
      const site = tooth?.sites[s]
      if (!tooth || tooth.missing || !site || site.depth === null) {
        flush()
        return
      }
      const recession = site.recession ?? 0
      run.push({
        x: i * TOOTH + k * SITE + SITE / 2, margin: y(recession), base: y(recession + site.depth),
        depth: site.depth, bleeding: site.bleeding, suppuration: site.suppuration,
      })
    })
  })
  flush()

  const line = (points: [number, number][]) => points.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ')
  const marker = (p: Point): ReactNode => {
    const side = rootsUp ? -1 : 1
    if (p.depth < 4) return null
    return (
      <g className={p.depth >= 6 ? 'fill-danger' : 'fill-warning'}>
        {p.depth >= 6
          ? <path d={`M${p.x},${p.base - 5} l5,9 h-10 z`} />
          : <rect x={p.x - 3.5} y={p.base - 3.5} width="7" height="7" />}
        <text x={p.x} y={p.base + side * 9 + 3} textAnchor="middle" fontSize="9" fontWeight="700">{p.depth}</text>
      </g>
    )
  }

  return (
    <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={label} className="block">
      <defs>
        <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="5" className="stroke-danger" strokeWidth="1.5" opacity="0.45" />
        </pattern>
      </defs>
      {[-5, 5, 10, 15].map((mm) => <line key={mm} x1="0" x2={width} y1={y(mm)} y2={y(mm)} className="stroke-line" strokeWidth="1" />)}
      <line x1="0" x2={width} y1={cej} y2={cej} className="stroke-muted" strokeWidth="1.5" strokeDasharray="2 3" />
      {arch.map((n, i) => {
        const tooth = chart[n]
        const x = i * TOOTH
        return (
          <g key={n}>
            {i > 0 && <line x1={x} x2={x} y1="0" y2={HEIGHT} className="stroke-line" />}
            {tooth?.missing && <path d={`M${x + 12},14 L${x + TOOTH - 12},${HEIGHT - 14} M${x + TOOTH - 12},14 L${x + 12},${HEIGHT - 14}`} className="stroke-muted" opacity="0.5" />}
            {tooth?.implant && !tooth.missing && (
              <path d={line([0, 1, 2, 3, 4, 5, 6].map((j) => [x + (j % 2 ? 48 : 36), y(2 + j * 1.8)] as [number, number]))}
                fill="none" className="stroke-muted" strokeWidth="1.5" opacity="0.6" />
            )}
          </g>
        )
      })}
      {segments.map((points) => {
        const margin = points.map((p) => [p.x, p.margin] as [number, number])
        const base = points.map((p) => [p.x, p.base] as [number, number])
        return (
          <g key={points[0]!.x}>
            <path d={`${line([...margin, ...[...base].reverse()])} Z`} fill={`url(#${hatch})`} />
            <path d={line(margin)} fill="none" className="stroke-brand" strokeWidth="2" strokeLinejoin="round" />
            <path d={line(base)} fill="none" className="stroke-danger" strokeWidth="1.5" strokeDasharray="5 3" />
            {points.map((p) => (
              <g key={p.x}>
                {marker(p)}
                {p.bleeding && <circle cx={p.x} cy={p.margin} r="3.5" className="fill-danger" />}
                {p.suppuration && <path d={`M${p.x},${p.margin - 5} l5,5 l-5,5 l-5,-5 z`} fill="none" className="stroke-accent" strokeWidth="1.5" />}
              </g>
            ))}
          </g>
        )
      })}
    </svg>
  )
}
