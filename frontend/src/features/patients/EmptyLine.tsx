import type { ReactNode } from 'react'

/** A quiet one-line empty state with an optional action, instead of a tall placeholder. */
export function EmptyLine({ text, hint, action }: { text: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
      <p className="min-w-0 py-1 text-muted">{text}{hint && <span className="block text-xs">{hint}</span>}</p>
      {action}
    </div>
  )
}
