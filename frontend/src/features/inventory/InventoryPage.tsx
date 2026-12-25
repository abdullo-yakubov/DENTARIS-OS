import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Boxes, ClipboardCheck, ClipboardList, ClockIcon, Minus, Plus, Trash2 } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { StockBatch, StockItem, StockMovement } from '@/lib/types'
import { formatDateTime } from '../schedule/time'
import { useClinic } from '../schedule/queries'
import { EmptyStock } from './EmptyStock'
import { ExpiringPanel } from './ExpiringPanel'
import { awaitsFirstReceipt, formatDate, formatNumber, STATUSES, type Forecast, type ForecastStatus } from './forecast'
import { ForecastTable } from './ForecastTable'
import { OrderList } from './OrderList'
import { StatTile } from './StatTile'

type Dialog = { kind: 'create' } | { kind: 'receive' | 'issue' | 'detail'; item: StockItem } | { kind: 'writeoff'; item: StockItem; batch: StockBatch } | null
type Filter = 'all' | 'today' | 'expiring' | ForecastStatus

const matches = (r: Forecast, filter: Filter) => filter === 'all' || (filter === 'today' ? r.status === 'out' || r.status === 'order_now'
  : filter === 'expiring' ? r.expiringQuantity > 0 : r.status === filter)

/** Stock control: FEFO issue, batch receipts, write-offs with a mandatory reason. The movement log is append-only. */
export function InventoryPage() {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast(); const qc = useQueryClient()
  const [dlg, setDlg] = useState<Dialog>(null)
  const [f, setF] = useState({ name: '', unit: 'pcs', minLevel: '0', batch: '', expires: '', qty: '', cost: '0', reason: '' })
  const write = can(P.inventoryWrite)
  const { timeZone } = useClinic()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [listOpen, setListOpen] = useState(false)
  const forecast = useQuery({ queryKey: ['stock-forecast'], queryFn: () => get<Forecast[]>('/api/inventory/forecast') })
  const items = useQuery({ queryKey: ['stock'], queryFn: () => get<StockItem[]>('/api/inventory/items') })
  const detailItem = dlg && 'item' in dlg && (dlg.kind === 'detail' || dlg.kind === 'writeoff') ? dlg.item : null
  const batches = useQuery({ queryKey: ['stock-batches', detailItem?.id], enabled: !!detailItem, queryFn: () => get<StockBatch[]>(`/api/inventory/items/${detailItem!.id}/batches`) })
  const moves = useQuery({ queryKey: ['stock-moves', detailItem?.id], enabled: !!detailItem, queryFn: () => get<StockMovement[]>(`/api/inventory/items/${detailItem!.id}/movements`) })
  const done = () => { void qc.invalidateQueries({ queryKey: ['stock'] }); void qc.invalidateQueries({ queryKey: ['stock-forecast'] }); void qc.invalidateQueries({ queryKey: ['stock-batches'] }); void qc.invalidateQueries({ queryKey: ['stock-moves'] }) }
  const run = useMutation({
    mutationFn: async () => {
      if (!dlg) return
      if (dlg.kind === 'create') return post('/api/inventory/items', { name: f.name, unit: f.unit, minLevel: Number(f.minLevel) })
      if (dlg.kind === 'receive') return post(`/api/inventory/items/${dlg.item.id}/receive`, { batchNumber: f.batch, expiresOn: f.expires || null, quantity: Number(f.qty), unitCost: Number(f.cost) })
      if (dlg.kind === 'issue') return post(`/api/inventory/items/${dlg.item.id}/issue`, { quantity: Number(f.qty), reason: f.reason || null })
      if (dlg.kind === 'writeoff') return post(`/api/inventory/items/${dlg.item.id}/batches/${dlg.batch.id}/write-off`, { quantity: f.qty ? Number(f.qty) : null, reason: f.reason })
    },
    onSuccess: () => { done(); setDlg(null) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const open = (d: Dialog) => { setF({ name: '', unit: 'pcs', minLevel: '0', batch: '', expires: '', qty: '', cost: '0', reason: '' }); setDlg(d) }
  const openBatches = (itemId: string) => { const item = byId.get(itemId); if (item) open({ kind: 'detail', item }) }
  const byId = new Map((items.data ?? []).map((i) => [i.id, i]))
  const rows = forecast.data ?? []
  const count = (kind: Filter) => forecast.data ? rows.filter((r) => matches(r, kind)).length : null
  const needle = search.trim().toLowerCase()
  const visible = rows.filter((r) => matches(r, filter) && r.name.toLowerCase().includes(needle))
  const expiredItems = (items.data ?? []).filter((i) => i.expiredQuantity > 0)
  const firstItem = awaitsFirstReceipt(rows) ? byId.get(rows[0]?.itemId ?? '') : undefined
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (!run.isPending) run.mutate() }
  const Actions = <div className="flex justify-end gap-2"><Button type="button" variant="ghost" className="min-h-11" onClick={() => setDlg(null)}>{t('common.cancel')}</Button><Button type="submit" className="min-h-11" loading={run.isPending}>{t('inventory.confirm')}</Button></div>

  const rowActions = (r: Forecast) => {
    const item = byId.get(r.itemId)
    if (!item) return null
    return (
      <div className="flex flex-wrap gap-1 md:justify-end">
        <Button size="sm" variant="ghost" className="min-h-11" onClick={() => open({ kind: 'detail', item })}><ClipboardList size={14} /> {t('inventory.batches')}</Button>
        {write && <Button size="sm" variant="ghost" className="min-h-11" onClick={() => open({ kind: 'receive', item })}><ArrowDownToLine size={14} /> {t('inventory.receive')}</Button>}
        {write && <Button size="sm" variant="ghost" className="min-h-11" onClick={() => open({ kind: 'issue', item })}><ArrowUpFromLine size={14} /> {t('inventory.issue')}</Button>}
      </div>)
  }
  const failed = forecast.isError ? forecast : items.isError ? items : null

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold"><span className="icon-chip"><Boxes size={18} className="icon-anim" /></span>{t('inventory.title')}</h1>
          <p className="text-sm text-muted">{t('stock.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {rows.length > 0 && <Button variant="secondary" className="min-h-11" aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}><ClipboardCheck size={16} /> {t('stock.list.open')}</Button>}
          {write && <Button className="min-h-11" onClick={() => open({ kind: 'create' })}><Plus size={16} /> {t('inventory.newItem')}</Button>}
        </div>
      </div>
      {expiredItems.length > 0 && (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger print:hidden">
          <AlertTriangle size={16} className="icon-anim shrink-0" />
          <span>{t('inventory.expiredCount', { count: expiredItems.length })}</span>
          {expiredItems.map((i) => <Button key={i.id} variant="secondary" size="sm" className="h-auto min-h-11 max-w-full break-words" onClick={() => open({ kind: 'detail', item: i })}>{i.name}</Button>)}
        </div>)}
      {listOpen && <OrderList rows={rows} onClose={() => setListOpen(false)} />}
      <div className="print:hidden">
        {failed ? <ErrorState message={errorMessage(failed.error, t)} onRetry={() => { void forecast.refetch(); void items.refetch() }} />
          : !forecast.data || !items.data ? <Skeleton className="h-64" />
          : rows.length === 0 ? <EmptyStock onAdd={write ? () => open({ kind: 'create' }) : null} /> : (
            <>
              {firstItem && write && (
                <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 border-brand/40 p-4">
                  <p className="min-w-0 text-sm">{t('stock.start.next', { name: firstItem.name })}</p>
                  <Button className="min-h-11" onClick={() => open({ kind: 'receive', item: firstItem })}><ArrowDownToLine size={16} /> {t('inventory.receive')}</Button>
                </Card>)}
              <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile icon={ClipboardCheck} label={t('stock.tiles.today')} hint={t('stock.tiles.todayHint')} value={count('today')} tone="danger" onClick={() => setFilter('today')} />
                <StatTile icon={ClockIcon} label={t('stock.tiles.soon')} hint={t('stock.tiles.soonHint')} value={count('order_soon')} tone="warning" onClick={() => setFilter('order_soon')} />
                <StatTile icon={AlertTriangle} label={t('stock.tiles.expiring')} hint={t('stock.tiles.expiringHint')} value={count('expiring')} tone="warning" onClick={() => setFilter('expiring')} />
                <StatTile icon={Minus} label={t('stock.tiles.noData')} hint={t('stock.tiles.noDataHint')} value={count('no_data')} tone="neutral" onClick={() => setFilter('no_data')} />
              </div>
              <ExpiringPanel rows={rows} onOpen={openBatches} onShowAll={() => { setFilter('expiring'); setSearch('') }} />
              <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_16rem]">
                <Input type="search" className="h-11" aria-label={t('stock.search')} placeholder={t('stock.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
                <Select className="h-11" aria-label={t('stock.filter')} value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
                  <option value="all">{t('stock.all')}</option>
                  <option value="today">{t('stock.tiles.today')}</option>
                  <option value="expiring">{t('stock.tiles.expiring')}</option>
                  {STATUSES.map((x) => <option key={x} value={x}>{t(`stock.statuses.${x}`)}</option>)}
                </Select>
              </div>
              {visible.length === 0 ? <Card><EmptyState title={t('stock.nothing')} action={<Button variant="secondary" className="min-h-11" onClick={() => { setFilter('all'); setSearch('') }}>{t('stock.reset')}</Button>} /></Card>
                : <ForecastTable rows={visible} expired={(id) => byId.get(id)?.expiredQuantity ?? 0} actions={rowActions} />}
              <p className="mt-3 text-xs text-muted">{t('stock.formula')}</p>
            </>)}
      </div>

      <Modal open={dlg?.kind === 'create'} onOpenChange={(o) => { if (!o) setDlg(null) }} title={t('inventory.newItem')}>
        <form className="grid gap-3" onSubmit={submit}>
          <Field label={t('inventory.name')}>{(a) => <Input {...a} required maxLength={200} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
          <Field label={t('inventory.unit')}>{(a) => <Input {...a} required maxLength={20} value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} />}</Field>
          <Field label={t('inventory.minLevel')}>{(a) => <Input {...a} type="number" min="0" step="any" value={f.minLevel} onChange={(e) => setF({ ...f, minLevel: e.target.value })} />}</Field>
          {Actions}
        </form>
      </Modal>
      <Modal open={dlg?.kind === 'receive'} onOpenChange={(o) => { if (!o) setDlg(null) }} title={t('inventory.receive')} description={dlg && 'item' in dlg ? dlg.item.name : undefined}>
        <form className="grid gap-3" onSubmit={submit}>
          <Field label={t('inventory.batchNumber')}>{(a) => <Input {...a} required maxLength={60} value={f.batch} onChange={(e) => setF({ ...f, batch: e.target.value })} />}</Field>
          <Field label={t('inventory.expiresOn')}>{(a) => <Input {...a} type="date" value={f.expires} onChange={(e) => setF({ ...f, expires: e.target.value })} />}</Field>
          <Field label={t('inventory.quantity')}>{(a) => <Input {...a} required type="number" min="0.001" step="any" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />}</Field>
          <Field label={t('inventory.unitCost')}>{(a) => <Input {...a} type="number" min="0" step="0.01" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} />}</Field>
          {Actions}
        </form>
      </Modal>
      <Modal open={dlg?.kind === 'issue'} onOpenChange={(o) => { if (!o) setDlg(null) }} title={t('inventory.issue')} description={dlg && 'item' in dlg ? `${dlg.item.name} — ${t('inventory.fefo')}` : undefined}>
        <form className="grid gap-3" onSubmit={submit}>
          <Field label={t('inventory.quantity')}>{(a) => <Input {...a} required type="number" min="0.001" step="any" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />}</Field>
          <Field label={t('inventory.reason')}>{(a) => <Input {...a} maxLength={300} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />}</Field>
          {Actions}
        </form>
      </Modal>
      <Modal open={dlg?.kind === 'writeoff'} onOpenChange={(o) => { if (!o) setDlg(null) }} title={t('inventory.writeOff')} description={dlg?.kind === 'writeoff' ? `${dlg.item.name} · ${dlg.batch.batchNumber}` : undefined}>
        <form className="grid gap-3" onSubmit={submit}>
          <Field label={t('inventory.quantityOptional')}>{(a) => <Input {...a} type="number" min="0.001" step="any" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />}</Field>
          <Field label={t('inventory.reason')}>{(a) => <Input {...a} required maxLength={300} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />}</Field>
          {Actions}
        </form>
      </Modal>
      <Modal open={dlg?.kind === 'detail'} onOpenChange={(o) => { if (!o) setDlg(null) }} title={t('inventory.batches')} description={dlg && 'item' in dlg ? dlg.item.name : undefined}>
        {batches.isError || moves.isError ? <ErrorState message={errorMessage(batches.error ?? moves.error, t)} onRetry={() => { void batches.refetch(); void moves.refetch() }} />
          : !batches.data || !moves.data ? <Skeleton className="h-24" /> : (
          <div className="grid gap-4">
            {batches.data.length === 0 && <p className="text-sm text-muted">{t('stock.noBatches')}</p>}
            <ul className="divide-y divide-line text-sm">
              {batches.data.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0 break-words"><b>{b.batchNumber}</b> · {formatNumber(b.remaining, i18n.language)}/{formatNumber(b.received, i18n.language)} · {formatDate(b.expiresOn, i18n.language)} {b.expired && <Badge tone="danger">{t('inventory.expired')}</Badge>}</span>
                  {write && b.remaining > 0 && dlg?.kind === 'detail' && <Button size="sm" variant="ghost" className="min-h-11" onClick={() => open({ kind: 'writeoff', item: dlg.item, batch: b })}><Trash2 size={14} /> {t('inventory.writeOff')}</Button>}
                </li>))}
            </ul>
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase text-muted">{t('inventory.log')}</h3>
              <ul className="max-h-40 overflow-auto break-words text-xs text-muted">
                {moves.data.map((m) => <li key={m.id}>{formatDateTime(m.at, timeZone, i18n.language)} · {t(`inventory.kind.${m.kind}`, m.kind)} {formatNumber(m.quantity, i18n.language)} · {m.batchNumber}{m.reason ? ` · ${m.reason}` : ''}</li>)}
              </ul>
            </div>
          </div>)}
      </Modal>
    </div>
  )
}
