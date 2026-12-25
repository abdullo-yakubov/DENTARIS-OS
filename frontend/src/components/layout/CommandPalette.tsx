import { useQuery } from '@tanstack/react-query'
import { CornerDownLeft, Search, User } from '@/components/icons'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import type { Paged, Patient } from '@/lib/types'
import { cn, fullName } from '@/lib/utils'
import { Modal } from '../ui/dialog'

type Item = { key: string; label: string; hint?: string; run: () => void; icon: 'nav' | 'patient' }

export function CommandPalette({ open, onOpenChange, links }: { open: boolean; onOpenChange: (o: boolean) => void; links: { to: string; label: string }[] }) {
  const { t } = useTranslation()
  const { can } = useAuth()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const [debounced, setDebounced] = useState('')
  useEffect(() => { const h = setTimeout(() => setDebounced(q.trim()), 200); return () => clearTimeout(h) }, [q])
  useEffect(() => { if (!open) { setQ(''); setIdx(0) } }, [open])

  const patients = useQuery({
    queryKey: ['palette-patients', debounced],
    enabled: open && debounced.length >= 2 && can(P.patientsRead),
    queryFn: () => get<Paged<Patient>>(`/api/patients?pageSize=5&q=${encodeURIComponent(debounced)}`),
  })

  const items = useMemo<Item[]>(() => {
    const go = (to: string) => () => { onOpenChange(false); nav(to) }
    const needle = q.trim().toLowerCase()
    const nav_ = links.filter((l) => !needle || l.label.toLowerCase().includes(needle)).map<Item>((l) => ({ key: l.to, label: l.label, run: go(l.to), icon: 'nav' }))
    const pts = (patients.data?.items ?? []).map<Item>((p) => ({ key: p.id, label: fullName(p), hint: `№ ${p.number}`, run: go(`/patients/${p.id}`), icon: 'patient' }))
    return [...nav_, ...pts]
  }, [q, links, patients.data, nav, onOpenChange])

  // Keep the highlighted option visible while the arrows move through a long list.
  const activeKey = items[idx]?.key
  useEffect(() => { if (activeKey) document.getElementById(`pal-${activeKey}`)?.scrollIntoView?.({ block: 'nearest' }) }, [activeKey])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.max(0, Math.min(i + 1, items.length - 1))) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); items[idx]?.run() }
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('common.commandHint')}>
      <div className="relative">
        <Search size={16} className="absolute left-3 top-3 text-muted" aria-hidden />
        <input autoFocus role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={items[idx] ? `pal-${items[idx].key}` : undefined}
          value={q} onChange={(e) => { setQ(e.target.value); setIdx(0) }} onKeyDown={onKey} placeholder={t('patients.searchPlaceholder')}
          className="h-10 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm" />
      </div>
      <ul id="palette-list" role="listbox" className="mt-3 max-h-72 overflow-y-auto">
        {items.map((it, i) => (
          <li key={it.key} id={`pal-${it.key}`} role="option" aria-selected={i === idx} onMouseEnter={() => setIdx(i)} onClick={it.run}
            className={cn('flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm', i === idx && 'bg-surface-2')}>
            {it.icon === 'patient' ? <User size={16} className="text-accent" aria-hidden /> : <CornerDownLeft size={16} className="text-muted" aria-hidden />}
            <span className="flex-1">{it.label}</span>{it.hint && <span className="text-xs text-muted">{it.hint}</span>}
          </li>
        ))}
        {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">{t('patients.empty')}</li>}
      </ul>
    </Modal>
  )
}
