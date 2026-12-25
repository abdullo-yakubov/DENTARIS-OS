import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ErrorState, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDateTime } from './time'
import type { FreeSlot } from './types'

/** "Best free times" from the server, with its reasons translated. */
export function SlotPicker({ from, duration, dentistId, timeZone, onPick }: {
  from: string; duration: number; dentistId: string; timeZone: string; onPick: (slot: FreeSlot) => void
}) {
  const { t, i18n } = useTranslation()
  const valid = !!from && Number.isInteger(duration) && duration >= 5 && duration <= 480
  const q = useQuery({
    queryKey: ['schedule', 'slots', from, duration, dentistId], enabled: valid,
    queryFn: () => get<FreeSlot[]>(`/api/schedule/slots?${new URLSearchParams({ durationMinutes: String(duration), from, days: '7', limit: '12', ...(dentistId ? { dentistId } : {}) })}`),
  })
  if (!valid) return null
  return (
    <section aria-label={t('planner.slots.title')}>
      <h3 className="mb-1 text-sm font-medium">{t('planner.slots.title')}</h3>
      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
        : !q.data ? <Skeleton className="h-20" />
        : q.data.length === 0 ? <p className="text-sm text-muted">{t('planner.slots.empty')}</p> : (
          <ul className="max-h-48 space-y-1 overflow-auto">
            {q.data.map((s) => (
              <li key={`${s.dentistId}-${s.startsAt}`}>
                <button type="button" onClick={() => onPick(s)} className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-1 text-left text-sm hover:bg-surface-2">
                  <span><span className="font-medium tabular-nums">{formatDateTime(s.startsAt, timeZone, i18n.language)}</span> · {s.dentistName}</span>
                  <span className="text-xs text-muted">{s.reasons.map((r) => t(`planner.reason.${r}`, r)).join(', ')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}
