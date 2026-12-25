import { useQuery } from '@tanstack/react-query'
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table'
import { ChevronLeft, ChevronRight, Plus, Search } from '@/components/icons'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { Paged, Patient } from '@/lib/types'
import { fullName } from '@/lib/utils'
import { PatientFormDialog } from './PatientForm'
import { intlLocale } from '@/lib/format'

const col = createColumnHelper<Patient>()
const PAGE_SIZE = 20

export function PatientsPage() {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  const [archived, setArchived] = useState(false)
  const creating = params.get('new') === '1' && can(P.patientsWrite)
  useEffect(() => { const h = setTimeout(() => { setTerm(q.trim()); setPage(1) }, 250); return () => clearTimeout(h) }, [q])

  const query = useQuery({
    queryKey: ['patients', term, page, archived],
    placeholderData: (prev) => prev,
    queryFn: () => get<Paged<Patient>>(`/api/patients?page=${page}&pageSize=${PAGE_SIZE}&archived=${archived}&q=${encodeURIComponent(term)}`),
  })

  const columns = useMemo(() => [
    col.accessor('number', { header: t('patients.number'), cell: (c) => <span className="tabular-nums text-muted">{c.getValue()}</span> }),
    col.display({ id: 'name', header: t('patients.name'), cell: (c) => <Link className="font-medium text-accent hover:underline" to={`/patients/${c.row.original.id}`}>{fullName(c.row.original)}</Link> }),
    col.accessor('birthDate', { header: t('patients.birthDate'), cell: (c) => c.getValue() ? new Date(c.getValue() as string).toLocaleDateString(intlLocale(i18n.language)) : '—' }),
    col.accessor('phone', { header: t('patients.phone'), cell: (c) => c.getValue() ?? '—' }),
    col.accessor('createdAt', { header: t('patients.created'), cell: (c) => new Date(c.getValue()).toLocaleDateString(intlLocale(i18n.language)) }),
  ], [t, i18n.language])
  const table = useReactTable({ data: query.data?.items ?? [], columns, getCoreRowModel: getCoreRowModel(), manualPagination: true })
  const pages = query.data ? Math.max(1, Math.ceil(query.data.total / PAGE_SIZE)) : 1

  return (
    <div>
      <PageHeader title={t('patients.title')} subtitle={query.data ? `${t('common.total')}: ${query.data.total}` : undefined}
        actions={<>
          {can(P.patientsMerge) && <Button asChild variant="secondary"><Link to="/patients/merge">{t('merge.link')}</Link></Button>}
          {can(P.patientsWrite) && <Button onClick={() => setParams({ new: '1' })}><Plus size={16} /> {t('patients.add')}</Button>}
        </>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="relative min-w-60 flex-1">
            <Search size={16} className="absolute left-3 top-3 text-muted" aria-hidden />
            <Input aria-label={t('common.search')} className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('patients.searchPlaceholder')} />
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setPage(1) }} /> {t('patients.showArchived')}</label>
        </div>
        {query.isError ? <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} /> : query.isLoading ? (
          <div className="space-y-3 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : query.data && query.data.items.length === 0 ? (
          <EmptyState title={t('patients.empty')} hint={t('patients.emptyHint')} action={can(P.patientsWrite) ? <Button onClick={() => setParams({ new: '1' })}><Plus size={16} /> {t('patients.add')}</Button> : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs uppercase tracking-wide text-muted">
                {table.getHeaderGroups().map((hg) => <tr key={hg.id}>{hg.headers.map((h) => <th key={h.id} scope="col" className="px-4 py-3 font-medium">{flexRender(h.column.columnDef.header, h.getContext())}</th>)}</tr>)}
              </thead>
              <tbody className="divide-y divide-line">
                {table.getRowModel().rows.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-2/60">
                    {r.getVisibleCells().map((c) => <td key={c.id} className="px-4 py-3">{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-line p-3 text-sm text-muted">
          <span>{t('common.page')} {page} {t('common.of')} {pages}</span>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" aria-label={t('common.prev')} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft size={16} /></Button>
            <Button variant="ghost" size="sm" aria-label={t('common.next')} disabled={page >= pages} onClick={() => setPage((p) => p + 1)}><ChevronRight size={16} /></Button>
          </div>
        </div>
      </Card>
      <PatientFormDialog open={creating} onOpenChange={(o) => { if (!o) setParams({}) }} />
    </div>
  )
}

export function ArchivedBadge() { const { t } = useTranslation(); return <Badge tone="warning">{t('patients.archived')}</Badge> }
