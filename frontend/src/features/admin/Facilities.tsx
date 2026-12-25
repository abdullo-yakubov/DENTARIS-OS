import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Armchair, Building2, DoorOpen, Plus } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, ErrorState, Input, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { Branch } from '@/lib/types'

const KEY = ['branches']

function AddRow({ placeholder, onAdd, busy }: { placeholder: string; onAdd: (name: string) => void; busy: boolean }) {
  const [name, setName] = useState('')
  return (
    <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { onAdd(name.trim()); setName('') } }}>
      <Input aria-label={placeholder} placeholder={placeholder} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      <Button type="submit" variant="secondary" disabled={busy || !name.trim()} aria-label={placeholder}><Plus className="size-4" /></Button>
    </form>
  )
}

export function Facilities() {
  const { t } = useTranslation()
  const { can } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const manage = can(P.clinicManage)
  const q = useQuery({ queryKey: KEY, queryFn: () => get<Branch[]>('/api/clinic/branches') })
  const m = useMutation({
    mutationFn: ({ url, body }: { url: string; body?: unknown }) => post<Branch[]>(url, body),
    onSuccess: (r) => qc.setQueryData(KEY, r),
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const run = (url: string, body?: unknown) => m.mutate({ url, body })

  return (
    <section className="mb-6">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><Building2 className="size-5 text-brand-600" />{t('facilities.title')}</h2>
      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : !q.data ? <Skeleton className="h-40" /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {q.data.map((b) => (
            <Card key={b.id} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">{b.name}</div>
                {b.isPrimary && <Badge tone="brand">{t('facilities.primary')}</Badge>}
              </div>
              {b.address && <div className="text-sm text-slate-500">{b.address}</div>}
              <ul className="mt-3 space-y-3">
                {b.rooms.map((r) => (
                  <li key={r.id} className={r.isActive ? '' : 'opacity-50'}>
                    <div className="flex items-center justify-between text-sm font-medium">
                      <span className="flex items-center gap-1.5"><DoorOpen className="size-4 text-blue-500" />{r.name}</span>
                      {manage && r.isActive && <Button variant="ghost" onClick={() => run(`/api/clinic/rooms/${r.id}/archive`)}>{t('facilities.archive')}</Button>}
                    </div>
                    <ul className="ml-6 mt-1 space-y-1">
                      {r.chairs.map((c) => (
                        <li key={c.id} className={`flex items-center justify-between text-sm ${c.isActive ? '' : 'opacity-50 line-through'}`}>
                          <span className="flex items-center gap-1.5"><Armchair className="size-4 text-emerald-500" />{c.name}</span>
                          {manage && c.isActive && <Button variant="ghost" onClick={() => run(`/api/clinic/chairs/${c.id}/archive`)}>{t('facilities.archive')}</Button>}
                        </li>
                      ))}
                    </ul>
                    {manage && r.isActive && <div className="ml-6"><AddRow placeholder={t('facilities.addChair')} busy={m.isPending} onAdd={(name) => run(`/api/clinic/rooms/${r.id}/chairs`, { name })} /></div>}
                  </li>
                ))}
                {!b.rooms.length && <li className="text-sm text-slate-500">{t('facilities.noRooms')}</li>}
              </ul>
              {manage && <AddRow placeholder={t('facilities.addRoom')} busy={m.isPending} onAdd={(name) => run(`/api/clinic/branches/${b.id}/rooms`, { name })} />}
            </Card>
          ))}
          {manage && (
            <Card className="p-4">
              <div className="mb-1 text-sm font-medium">{t('facilities.newBranch')}</div>
              <AddRow placeholder={t('facilities.branchName')} busy={m.isPending} onAdd={(name) => run('/api/clinic/branches', { name })} />
            </Card>
          )}
        </div>
      )}
    </section>
  )
}
