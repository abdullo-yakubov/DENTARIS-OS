import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Field, Input } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import type { Paged, Patient } from '@/lib/types'
import { fullName } from '@/lib/utils'

export function PatientPicker({ selectedId, selectedName, error, label, onPick }: {
  selectedId: string; selectedName: string; error?: string | undefined; label?: string; onPick: (patient: Patient) => void
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const q = search.trim()
  const found = useQuery({
    queryKey: ['patient-lookup', search], enabled: q.length >= 2,
    queryFn: () => get<Paged<Patient>>(`/api/patients?pageSize=8&q=${encodeURIComponent(q)}`),
  })
  return (
    <div>
      <Field label={label ?? t('schedule.patient')} error={error} hint={selectedName || undefined}>
        {(a) => <Input {...a} type="search" placeholder={t('schedule.pickPatient')} value={search} onChange={(e) => setSearch(e.target.value)} />}
      </Field>
      {found.isError && q.length >= 2 && <p role="alert" className="mt-1 text-xs text-danger">{t('common.error')}</p>}
      {found.data && q.length >= 2 && (
        <ul className="mt-2 max-h-40 overflow-auto rounded-lg border border-line" aria-label={t('schedule.patient')}>
          {found.data.items.length === 0 && <li className="p-3 text-sm text-muted">{t('patients.empty')}</li>}
          {found.data.items.map((p) => (
            <li key={p.id}>
              <button type="button" aria-pressed={p.id === selectedId} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm hover:bg-surface-2" onClick={() => { onPick(p); setSearch('') }}>
                <span>{fullName(p)}</span><span className="text-muted">№ {p.number}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
