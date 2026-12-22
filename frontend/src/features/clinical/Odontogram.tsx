import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { ToothEntry, ToothEntryKind } from '@/lib/types'
import { cn } from '@/lib/utils'

export type Dentition = 'permanent' | 'primary'

/** FDI layout as displayed to the clinician: patient's right is on the viewer's left. */
export const ROWS: Record<Dentition, { upper: number[]; lower: number[] }> = {
  permanent: {
    upper: [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
    lower: [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
  },
  primary: {
    upper: [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
    lower: [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
  },
}

/** Marker = letter + shape, never colour alone. */
const MARK: Record<ToothEntryKind, { letter: string; shape: 'circle' | 'diamond' | 'square' | 'triangle' | 'ring' }> = {
  Finding: { letter: 'F', shape: 'circle' },
  Diagnosis: { letter: 'D', shape: 'diamond' },
  ExistingRestoration: { letter: 'R', shape: 'square' },
  PlannedProcedure: { letter: 'P', shape: 'triangle' },
  CompletedProcedure: { letter: 'C', shape: 'ring' },
}
const KIND_ORDER: ToothEntryKind[] = ['Finding', 'Diagnosis', 'ExistingRestoration', 'PlannedProcedure', 'CompletedProcedure']

function Shape({ shape }: { shape: (typeof MARK)[ToothEntryKind]['shape'] }) {
  const c = 'fill-current'
  switch (shape) {
    case 'circle': return <circle cx="6" cy="6" r="5" className={c} />
    case 'diamond': return <path d="M6 0.5 11.5 6 6 11.5 0.5 6Z" className={c} />
    case 'square': return <rect x="1" y="1" width="10" height="10" className={c} />
    case 'triangle': return <path d="M6 0.5 11.5 11 0.5 11Z" className={c} />
    case 'ring': return <circle cx="6" cy="6" r="4.2" className="fill-none stroke-current" strokeWidth="2" />
  }
}

function Marker({ kind }: { kind: ToothEntryKind }) {
  const m = MARK[kind]
  return (
    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold leading-none text-brand">
      <svg viewBox="0 0 12 12" width="9" height="9" aria-hidden="true"><Shape shape={m.shape} /></svg>{m.letter}
    </span>
  )
}

/** Simple tooth glyph; molars get a wider crown, incisors a narrower one. Purely presentational. */
function Crown({ n }: { n: number }) {
  const pos = n % 10
  const w = pos >= 6 ? 26 : pos >= 4 ? 21 : 16
  return (
    <svg viewBox="0 0 32 36" width="30" height="34" aria-hidden="true">
      <path d={`M${16 - w / 2} 6 Q16 -2 ${16 + w / 2} 6 L${16 + w / 2 - 2} 24 Q16 34 ${16 - w / 2 + 2} 24Z`}
        className="fill-surface stroke-current" strokeWidth="1.5" />
    </svg>
  )
}

export function Odontogram({ entries, selected, onSelect, dentition }: {
  entries: ToothEntry[]; selected: number | null; onSelect: (n: number) => void; dentition: Dentition
}) {
  const { t } = useTranslation()
  const grid = useRef<HTMLDivElement>(null)
  const { upper, lower } = ROWS[dentition]
  const all = [...upper, ...lower]
  const focusable = selected && all.includes(selected) ? selected : upper[0]!

  const byTooth = new Map<number, Set<ToothEntryKind>>()
  for (const e of entries) {
    if (e.resolvedAt) continue
    const s = byTooth.get(e.tooth) ?? new Set<ToothEntryKind>()
    s.add(e.kind); byTooth.set(e.tooth, s)
  }

  const move = (from: number, key: string) => {
    const ur = upper.indexOf(from), lr = lower.indexOf(from)
    const row = ur >= 0 ? upper : lower
    const i = ur >= 0 ? ur : lr
    let target: number | undefined
    if (key === 'ArrowRight') target = row[Math.min(i + 1, row.length - 1)]
    else if (key === 'ArrowLeft') target = row[Math.max(i - 1, 0)]
    else if (key === 'ArrowDown' && ur >= 0) target = lower[i]
    else if (key === 'ArrowUp' && lr >= 0) target = upper[i]
    else if (key === 'Home') target = row[0]
    else if (key === 'End') target = row[row.length - 1]
    if (target === undefined) return false
    grid.current?.querySelector<HTMLButtonElement>(`[data-tooth="${target}"]`)?.focus()
    return true
  }

  const renderRow = (row: number[], label: string) => (
    <div role="group" aria-label={label} className="flex justify-center gap-1">
      {row.map((n, idx) => {
        const kinds = byTooth.get(n)
        const mid = idx === row.length / 2
        return (
          <button key={n} type="button" data-tooth={n}
            tabIndex={n === focusable ? 0 : -1}
            aria-pressed={selected === n}
            aria-label={`${t('chart.tooth')} ${n}${kinds ? ': ' + KIND_ORDER.filter((k) => kinds.has(k)).map((k) => t(`chart.kinds.${k}`)).join(', ') : ''}`}
            onClick={() => onSelect(n)}
            onKeyDown={(e) => { if (move(n, e.key)) e.preventDefault() }}
            className={cn(
              'flex w-9 flex-col items-center gap-0.5 rounded-md border border-transparent px-0.5 py-1 text-fg hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
              mid && 'ml-3 border-l-line',
              selected === n && 'border-brand bg-brand/10',
            )}>
            <span className="text-[11px] font-medium text-muted">{n}</span>
            <Crown n={n} />
            <span className="flex min-h-[12px] flex-wrap justify-center gap-x-1">
              {kinds && KIND_ORDER.filter((k) => kinds.has(k)).map((k) => <Marker key={k} kind={k} />)}
            </span>
          </button>
        )
      })}
    </div>
  )

  return (
    <div ref={grid} className="overflow-x-auto py-2">
      <div className="mx-auto flex min-w-max flex-col gap-3">
        {renderRow(upper, t('chart.upper'))}
        <div className="h-px bg-line" aria-hidden="true" />
        {renderRow(lower, t('chart.lower'))}
      </div>
      <ul className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted" aria-label={t('chart.legend')}>
        {KIND_ORDER.map((k) => <li key={k} className="inline-flex items-center gap-1"><Marker kind={k} /> {t(`chart.kinds.${k}`)}</li>)}
      </ul>
    </div>
  )
}
