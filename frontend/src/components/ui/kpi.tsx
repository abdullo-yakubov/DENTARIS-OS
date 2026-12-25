import type { LucideIcon } from '@/components/icons'
import { useEffect, useState } from 'react'
import { reducedMotion } from '@/components/charts3d/stage'
import { useFormat } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Skeleton } from './primitives'

/** Count-up number that respects prefers-reduced-motion. */
export function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(reducedMotion() ? target : 0)
  useEffect(() => {
    if (reducedMotion()) { setV(target); return }
    const t0 = performance.now(); let raf = 0
    const tick = (t: number) => { const k = Math.min((t - t0) / ms, 1); setV(target * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

const tones = {
  teal: 'from-teal-500/20 to-teal-500/0 text-teal-600 dark:text-teal-500',
  blue: 'from-blue-500/20 to-blue-500/0 text-blue-600 dark:text-accent',
  amber: 'from-amber-500/25 to-amber-500/0 text-warning',
  rose: 'from-rose-500/20 to-rose-500/0 text-danger',
} as const

export function KpiCard({ icon: Icon, label, value, format, loading, tone = 'teal', hint }: {
  icon: LucideIcon; label: string; value: number; format?: (n: number) => string; loading?: boolean; tone?: keyof typeof tones; hint?: string
}) {
  const shown = useCountUp(value)
  const { number } = useFormat()
  return (
    <div className="card-glass group relative overflow-hidden rounded-card p-5">
      <div className={cn('pointer-events-none absolute -right-6 -top-6 h-28 w-28 rounded-full bg-gradient-to-br blur-xl transition-opacity group-hover:opacity-100', tones[tone])} aria-hidden />
      <div className="relative flex items-start justify-between">
        <div>
          <p className="text-sm text-muted">{label}</p>
          {loading ? <Skeleton className="mt-2 h-9 w-24" /> : <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">{format ? format(shown) : number(Math.round(shown))}</p>}
          {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
        </div>
        <span className={cn('icon-chip grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br', tones[tone])}><Icon size={22} className="icon-anim" /></span>
      </div>
    </div>
  )
}
