import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Card, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { AuditRow } from '@/lib/types'

export function AuditPage() {
  const { t, i18n } = useTranslation()
  const q = useQuery({ queryKey: ['audit'], queryFn: () => get<AuditRow[]>('/api/audit') })
  const th = 'px-4 py-3 font-medium'
  return (
    <div>
      <PageHeader title={t('audit.title')} subtitle={t('audit.note')} />
      <Card>
        {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : !q.data ? <Skeleton className="m-4 h-40" /> : q.data.length === 0 ? <EmptyState title={t('audit.empty')} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs uppercase tracking-wide text-muted"><tr>
                <th scope="col" className={th}>{t('audit.when')}</th><th scope="col" className={th}>{t('audit.action')}</th><th scope="col" className={th}>{t('audit.entity')}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {q.data.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted">{new Date(r.occurredAt).toLocaleString(i18n.language)}</td>
                    <td className="px-4 py-3 font-mono text-xs">{r.action}</td>
                    <td className="px-4 py-3 text-muted">{r.entityType}{r.entityId ? ` · ${r.entityId.slice(0, 8)}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
