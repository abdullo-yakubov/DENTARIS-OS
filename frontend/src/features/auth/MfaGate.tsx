import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { AlertTriangle } from '@/components/icons'
import { get } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { intlLocale } from '@/lib/format'

interface MfaRequirement { required: boolean; enrolled: boolean; enforced: boolean; deadline: string | null }

const ENROLMENT_PATH = '/security'

/**
 * Leads a person who must enrol to the security page and warns them during the grace period.
 * The restriction itself is on the server (403 `security.mfa_required`); this only explains it.
 */
export function MfaGate() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const { pathname } = useLocation()
  const q = useQuery({
    queryKey: ['mfa-requirement', user?.id],
    queryFn: () => get<MfaRequirement>('/api/auth/mfa/requirement'),
    enabled: !!user,
    refetchInterval: 60_000,
  })
  const r = q.data
  if (!r?.required || r.enrolled) return null
  if (r.enforced && pathname !== ENROLMENT_PATH) return <Navigate to={ENROLMENT_PATH} replace />

  const date = r.deadline ? new Date(r.deadline).toLocaleDateString(intlLocale(i18n.language)) : ''
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-warning/15 p-3 text-sm">
      <AlertTriangle size={18} className="shrink-0 text-warning" aria-hidden />
      <p>{r.enforced ? t('security2fa.gate.enforced') : t('security2fa.gate.grace', { date })}</p>
      {pathname !== ENROLMENT_PATH && <Link className="inline-flex min-h-11 items-center font-medium text-brand underline" to={ENROLMENT_PATH}>{t('security2fa.gate.setUp')}</Link>}
    </div>
  )
}
