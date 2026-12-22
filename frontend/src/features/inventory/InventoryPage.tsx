import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Boxes, ClipboardList, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Skeleton } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import type { StockBatch, StockItem, StockMovement } from '@/lib/types'

type Dialog = { kind: 'create' } | { kind: 'receive' | 'issue' | 'detail'; item: StockItem } | { kind: 'writeoff'; item: StockItem; batch: StockBatch } | null

/** Stock control: FEFO issue, batch receipts, write-offs with a mandatory reason. The movement log is append-only. */
export function InventoryPage() {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const toast = useToast(); const qc = useQueryClient()
  const [dlg, setDlg] = useState<Dialog>(null)
  const [f, setF] = useState({ name: '', unit: 'pcs', minLevel: '0', batch: '', expires: '', qty: '', cost: '0', reason: '' })
  const write = can(P.inventoryWrite)
  const items = useQuery({ queryKey: ['stock'], queryFn: () => get<StockItem[]>('/api/inventory/items') })
  const detailItem = dlg && 'item' in dlg && (dlg.kind === 'detail' || dlg.kind === 'writeoff') ? dlg.item : null
  const batches = useQuery({ queryKey: ['stock-batches', detailItem?.id], enabled: !!detailItem, queryFn: () => get<StockBatch[]>(`/api/inventory/items/${detailItem!.id}/batches`) })
  const moves = useQuery({ queryKey: ['stock-moves', detailItem?.id], enabled: !!detailItem, queryFn: () => get<StockMovement[]>(`/api/inventory/items/${detailItem!.id}/movements`) })
  const done = () => { void qc.invalidateQueries({ queryKey: ['stock'] }); void qc.invalidateQueries({ queryKey: ['stock-batches'] }); void qc.invalidateQueries({ queryKey: ['stock-moves'] }) }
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
  const fmt = (d: string | null) => d ? new Date(d).toLocaleDateString(i18n.language) : '—'
  const lowCount = (items.data ?? []).filter((i) => i.low).length
  const expiredCount = (items.data ?? []).filter((i) => i.expiredQuantity > 0).length
  const submit = (e: React.FormEvent) => { e.preventDefault(); run.mutate() }
  const Actions = <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setDlg(null)}>{t('common.cancel')}</Button><Button type="submit" loading={run.isPending}>{t('inventory.confirm')}</Button></div>

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><span className="icon-chip"><Boxes size={18} className="icon-anim" /></span>{t('inventory.title')}</h1>
        {write && <Button onClick={() => open({ kind: 'create' })}><Plus size={16} /> {t('inventory.newItem')}</Button>}
      </div>
      {(lowCount > 0 || expiredCount > 0) && (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
          <AlertTriangle size={16} className="icon-anim" />
          {lowCount > 0 && <span>{t('inventory.lowCount', { count: lowCount })}</span>}
          {expiredCount > 0 && <span>{t('inventory.expiredCount', { count: expiredCount })}</span>}
        </div>)}
      <Card className="overflow-x-auto p-0">
        {items.isLoading ? <Skeleton className="m-4 h-32" />
          : items.isError ? <ErrorState message={errorMessage(items.error, t)} onRetry={() => void items.refetch()} />
          : !items.data?.length ? <EmptyState title={t('inventory.empty')} />
          : <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted"><tr><th className="p-3">{t('inventory.name')}</th><th className="p-3">{t('inventory.onHand')}</th><th className="p-3">{t('inventory.minLevel')}</th><th className="p-3">{t('inventory.nextExpiry')}</th><th className="p-3" /></tr></thead>
              <tbody className="divide-y divide-line">
                {items.data.map((i) => (
                  <tr key={i.id}>
                    <td className="p-3 font-medium">{i.name}</td>
                    <td className="p-3">{i.onHand} {i.unit} {i.low && <Badge tone="warning">{t('inventory.low')}</Badge>} {i.expiredQuantity > 0 && <Badge tone="danger">{t('inventory.expired')}: {i.expiredQuantity}</Badge>}</td>
                    <td className="p-3">{i.minLevel}</td>
                    <td className="p-3">{fmt(i.nextExpiry)}</td>
                    <td className="p-3"><div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => open({ kind: 'detail', item: i })}><ClipboardList size={14} /> {t('inventory.batches')}</Button>
                      {write && <Button size="sm" variant="ghost" onClick={() => open({ kind: 'receive', item: i })}><ArrowDownToLine size={14} /> {t('inventory.receive')}</Button>}
                      {write && <Button size="sm" variant="ghost" onClick={() => open({ kind: 'issue', item: i })}><ArrowUpFromLine size={14} /> {t('inventory.issue')}</Button>}
                    </div></td>
                  </tr>))}
              </tbody>
            </table>}
      </Card>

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
        {batches.isLoading ? <Skeleton className="h-24" /> : (
          <div className="grid gap-4">
            <ul className="divide-y divide-line text-sm">
              {(batches.data ?? []).map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span><b>{b.batchNumber}</b> · {b.remaining}/{b.received} · {fmt(b.expiresOn)} {b.expired && <Badge tone="danger">{t('inventory.expired')}</Badge>}</span>
                  {write && b.remaining > 0 && dlg?.kind === 'detail' && <Button size="sm" variant="ghost" onClick={() => open({ kind: 'writeoff', item: dlg.item, batch: b })}><Trash2 size={14} /> {t('inventory.writeOff')}</Button>}
                </li>))}
            </ul>
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase text-muted">{t('inventory.log')}</h3>
              <ul className="max-h-40 overflow-auto text-xs text-muted">
                {(moves.data ?? []).map((m) => <li key={m.id}>{new Date(m.at).toLocaleString(i18n.language)} · {t(`inventory.kind.${m.kind}`, m.kind)} {m.quantity} · {m.batchNumber}{m.reason ? ` · ${m.reason}` : ''}</li>)}
              </ul>
            </div>
          </div>)}
      </Modal>
    </div>
  )
}
