import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Card, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import type { AuditRow } from '@/lib/types'
import { auditActionKey } from './auditLabel'

export function AuditPage() {
  const { t } = useTranslation()
  const { dateTime } = useFormat()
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
                <th scope="col" className={th}>{t('audit.when')}</th><th scope="col" className={th}>{t('audit.action')}</th><th scope="col" className={th}>{t('audit.entity')}</th><th scope="col" className={th}>{t('audit.reason')}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {q.data.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted">{dateTime(r.occurredAt)}</td>
                    <td className="px-4 py-3"><span className="block font-medium">{t(auditActionKey(r.action), { defaultValue: r.action })}</span><span className="font-mono text-xs text-muted">{r.action}</span></td>
                    <td className="px-4 py-3 text-muted">{r.entityType && t(`auditlog.entities.${r.entityType}`, { defaultValue: r.entityType })}{r.entityId ? ` · ${r.entityId.slice(0, 8)}` : ''}</td>
                    <td className="min-w-40 break-words px-4 py-3">{r.reason}</td>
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
