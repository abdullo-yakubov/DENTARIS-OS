import type { LucideIcon } from '@/components/icons'
import { Skeleton } from '@/components/ui/primitives'
import { cn } from '@/lib/utils'

const tones = { brand: 'text-brand', warning: 'text-warning', danger: 'text-danger', neutral: 'text-muted' } as const

/** A count with a caption saying what was counted. Clickable when it leads somewhere; zero is never highlighted. */
export function StatTile({ icon: Icon, label, hint, value, tone, onClick }: {
  icon: LucideIcon; label: string; hint: string; value: number | null; tone: keyof typeof tones; onClick: () => void
}) {
  return (
    <button type="button" onClick={onClick} className="card-glass flex min-h-11 flex-col items-start gap-1 rounded-card p-4 text-left hover:bg-surface-2">
      <span className="flex items-center gap-2 text-sm font-medium"><Icon size={18} className={value ? tones[tone] : 'text-muted'} />{label}</span>
      {value === null ? <Skeleton className="h-9 w-12" /> : <span className={cn('text-3xl font-semibold tabular-nums', value ? tones[tone] : 'text-muted')}>{value}</span>}
      <span className="text-xs text-muted">{hint}</span>
    </button>
  )
}
