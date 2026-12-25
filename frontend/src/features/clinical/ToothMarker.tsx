import type { ToothEntryKind } from '@/lib/types'
import { MARK, type MarkShape } from './toothMarks'

export function Shape({ shape }: { shape: MarkShape }) {
  const c = 'fill-current'
  switch (shape) {
    case 'circle': return <circle cx="6" cy="6" r="5" className={c} />
    case 'diamond': return <path d="M6 0.5 11.5 6 6 11.5 0.5 6Z" className={c} />
    case 'square': return <rect x="1" y="1" width="10" height="10" className={c} />
    case 'triangle': return <path d="M6 0.5 11.5 11 0.5 11Z" className={c} />
    case 'ring': return <circle cx="6" cy="6" r="4.2" className="fill-none stroke-current" strokeWidth="2" />
  }
}

export function Marker({ kind, colored }: { kind: ToothEntryKind; colored?: boolean }) {
  const m = MARK[kind]
  return (
    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold leading-none text-brand" style={colored ? { color: m.color } : undefined}>
      <svg viewBox="0 0 12 12" width="9" height="9" aria-hidden="true"><Shape shape={m.shape} /></svg>{m.letter}
    </span>
  )
}
