import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router-dom'
import { get } from '@/lib/api'

/** Opening a merged card leads to the card that absorbed it. Renders nothing for an ordinary card. */
export function MergedCardRedirect({ patientId }: { patientId: string }) {
  const { t } = useTranslation()
  const info = useQuery({ queryKey: ['patient-merge-info', patientId], queryFn: () => get<{ patientId: string; mergedIntoId: string | null }>(`/api/patients/${patientId}/merge-info`) })
  if (!info.data?.mergedIntoId) return null
  return <><p role="status" className="text-sm text-muted">{t('merge.redirecting')}</p><Navigate replace to={`/patients/${info.data.mergedIntoId}`} /></>
}
