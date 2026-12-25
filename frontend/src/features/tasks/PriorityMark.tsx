import { useTranslation } from 'react-i18next'
import { AlertTriangle, ChevronDown, Minus } from '@/components/icons'
import { cn } from '@/lib/utils'
import type { TaskPriority } from './api'

const marks = { High: [AlertTriangle, 'text-danger'], Normal: [Minus, 'text-muted'], Low: [ChevronDown, 'text-muted'] } as const

/** Icon and text together: priority never depends on colour alone. */
export function PriorityMark({ priority }: { priority: TaskPriority }) {
  const { t } = useTranslation()
  const [Icon, color] = marks[priority]
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', color)}>
      <Icon className="size-3.5 shrink-0" aria-hidden />{t(`tasks.priority.${priority}`)}
    </span>
  )
}
