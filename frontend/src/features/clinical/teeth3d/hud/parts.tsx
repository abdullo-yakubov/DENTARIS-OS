import { useEffect, useRef, type ReactNode } from 'react'
import { easeOutCubic, reducedMotion } from '@/components/charts3d/stage'
import { cn } from '@/lib/utils'

export const glass = 'rounded-xl border border-white/10 bg-[#071426]/80 shadow-xl backdrop-blur-md'

/** A number that runs up to its value. Written past React, so a running number does not render the panel again. */
export function Count({ value, format }: { value: number; format: (n: number) => string }) {
  const node = useRef<HTMLSpanElement>(null), shown = useRef(0)
  useEffect(() => {
    const write = (n: number) => { shown.current = n; if (node.current) node.current.textContent = format(n) }
    const from = shown.current, start = performance.now()
    let frame = 0
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, now - start) / 700)
      write(from + (value - from) * easeOutCubic(k))
      if (k < 1) frame = requestAnimationFrame(step)
    }
    if (from === value || reducedMotion()) write(value)
    else step(start)
    return () => cancelAnimationFrame(frame)
  }, [value, format])
  return <span ref={node} className="tabular-nums" />
}

export interface Slice { id: string; share: number; color: string }
/** Ring of shares. Decorative: the same numbers stand next to it as text. */
export function Ring({ slices, active, children }: { slices: Slice[]; active?: string | undefined; children: ReactNode }) {
  const around = 2 * Math.PI * 42
  return (
    <div className="relative h-28 w-28 shrink-0">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r="42" fill="none" stroke="#ffffff14" strokeWidth="9" />
        {slices.map((s, i) => {
          const start = slices.slice(0, i).reduce((a, b) => a + b.share, 0), dim = active && active !== s.id
          return <circle key={s.id} cx="50" cy="50" r="42" fill="none" stroke={s.color} strokeWidth={active === s.id ? 13 : 9} opacity={dim ? 0.35 : 1}
            strokeDasharray={`${Math.max(0, s.share * around - 1.2)} ${around}`} strokeDashoffset={-start * around} className="transition-all duration-500" />
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}

export function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; text: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-0.5 rounded-lg bg-white/5 p-0.5">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={cn('h-7 rounded-md px-2.5 text-xs font-medium transition', value === o.id ? 'bg-brand text-brand-fg' : 'text-fg hover:bg-white/10')}>{o.text}</button>
      ))}
    </div>
  )
}

export function Slider({ label, value, min, max, step, text, onChange }: { label: string; value: number; min: number; max: number; step: number; text: string; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="text-muted">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={(e) => onChange(Number(e.target.value))} className="h-6 w-24 accent-[#2dd4bf]" />
      <span className="w-12 tabular-nums">{text}</span>
    </label>
  )
}
