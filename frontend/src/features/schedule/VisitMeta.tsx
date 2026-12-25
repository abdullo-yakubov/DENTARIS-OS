import { useTranslation } from 'react-i18next'
import { AlertTriangle, Phone } from '@/components/icons'
import type { Visit } from './types'

/** Facts about the patient shown next to a visit: phone and earlier missed visits (a count, never a prediction). */
export function VisitMeta({ visit }: { visit: Visit }) {
  const { t } = useTranslation()
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {visit.phone && <a className="inline-flex items-center gap-1 text-brand [@media(pointer:coarse)]:min-h-11" href={`tel:${visit.phone}`}><Phone size={12} aria-hidden />{visit.phone}</a>}
      {visit.previousNoShows > 0 && (
        <span className="inline-flex items-center gap-1 text-warning"><AlertTriangle size={12} aria-hidden />{t('planner.missed', { n: visit.previousNoShows })}</span>
      )}
    </span>
  )
}
