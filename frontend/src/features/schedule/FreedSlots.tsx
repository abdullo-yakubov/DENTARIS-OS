import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/primitives'
import { isFreed } from './status'
import { StatusBadge } from './StatusBadge'
import { durationMinutes, formatTime } from './time'
import type { OpenSlot, Visit } from './types'

/** Cancelled and missed visits of the day; upcoming ones can be offered to someone else. */
export function FreedSlots({ visits, timeZone, now, canBook, onCandidates }: {
  visits: Visit[]; timeZone: string; now: number; canBook: boolean; onCandidates: (slot: OpenSlot) => void
}) {
  const { t, i18n } = useTranslation()
  const freed = visits.filter((v) => isFreed(v.status))
  if (!freed.length) return null
  return (
    <section className="mt-3 rounded-card border border-line bg-surface p-3 print:hidden" aria-labelledby="freed-title">
      <h2 id="freed-title" className="mb-1 text-sm font-semibold">{t('planner.freed')}</h2>
      <ul className="divide-y divide-line">
        {freed.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
            <span className="tabular-nums">{formatTime(v.startsAt, timeZone, i18n.language)}</span>
            <span className="min-w-40 flex-1">{v.patientName} <span className="text-muted">· {v.dentistName}</span></span>
            <StatusBadge status={v.status} />
            {canBook && Date.parse(v.startsAt) > now && (
              <Button size="sm" variant="secondary" className="min-h-11"
                onClick={() => onCandidates({ dentistId: v.dentistId, startsAt: v.startsAt, durationMinutes: durationMinutes(v.startsAt, v.endsAt), chairId: v.chairId })}>
                {t('planner.who')}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
