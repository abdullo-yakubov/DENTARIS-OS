import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, ErrorState, Skeleton } from '@/components/ui/primitives'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { EmptyLine } from '@/features/patients/EmptyLine'

export interface BlockQuery<T> { data: T | undefined; error: Error | null; refetch: () => unknown }

/** One independent block of the home page with its own loading, no-access and error states. */
export function Block<T>({ title, caption, allowed, query, className, children }: {
  title: string; caption?: string; allowed: boolean; query: BlockQuery<T>; className?: string; children: (data: T) => ReactNode
}) {
  const { t } = useTranslation()
  const forbidden = !allowed || (query.error instanceof ApiError && query.error.status === 403)
  return (
    <Card className={cn('min-w-0 p-5', className)}>
      <h2 className="font-semibold">{title}</h2>
      {caption && <p className="mt-0.5 text-xs text-muted">{caption}</p>}
      <div className="mt-3">
        {forbidden ? <EmptyLine text={t('home.noAccess')} hint={t('home.noAccessHint')} />
          : query.data !== undefined ? children(query.data)
            : query.error ? <ErrorState onRetry={() => void query.refetch()} />
              : <Skeleton className="h-20" />}
      </div>
    </Card>
  )
}
