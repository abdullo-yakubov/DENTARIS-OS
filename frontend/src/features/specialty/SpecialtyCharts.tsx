import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { P, useAuth } from '@/lib/auth'
import { cn } from '@/lib/utils'
import type { Guard } from './common'
import { EndoTab } from './EndoTab'
import { ImplantTab } from './ImplantTab'
import { OrthoTab } from './OrthoTab'
import { PerioTab } from './PerioTab'
import './specialty.css'

const TABS = ['perio', 'endo', 'implant', 'ortho'] as const
type Tab = (typeof TABS)[number]

export function SpecialtyCharts({ patientId, archived }: { patientId: string; archived: boolean }) {
  const { t } = useTranslation()
  const { can } = useAuth()
  const [tab, setTab] = useState<Tab>('perio')
  const dirty = useRef(false)

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  const setDirty = useCallback((value: boolean) => { dirty.current = value }, [])
  const guard = useMemo<Guard>(() => ({
    setDirty,
    confirmDiscard: () => {
      if (!dirty.current) return true
      const ok = window.confirm(t('specialty.common.discard'))
      if (ok) dirty.current = false
      return ok
    },
  }), [setDirty, t])

  const select = (next: Tab) => {
    if (next !== tab && guard.confirmDiscard()) setTab(next)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length]!
    select(next)
    document.getElementById(`specialty-tab-${next}`)?.focus()
  }

  const props = { patientId, writable: !archived && can(P.clinicalWrite), guard }

  return (
    <div className="mt-4">
      <div role="tablist" aria-label={t('specialty.title')} onKeyDown={onKeyDown} className="flex gap-1 overflow-x-auto border-b border-line print:hidden">
        {TABS.map((id) => (
          <button key={id} id={`specialty-tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="specialty-panel"
            tabIndex={tab === id ? 0 : -1} onClick={() => select(id)}
            className={cn('min-h-11 whitespace-nowrap border-b-2 px-4 text-sm transition motion-reduce:transition-none',
              tab === id ? 'border-brand font-semibold text-fg' : 'border-transparent text-muted hover:text-fg')}>
            {t(`specialty.tabs.${id}`)}
          </button>
        ))}
      </div>
      <div id="specialty-panel" role="tabpanel" aria-labelledby={`specialty-tab-${tab}`}>
        {tab === 'perio' && <PerioTab {...props} />}
        {tab === 'endo' && <EndoTab {...props} />}
        {tab === 'implant' && <ImplantTab {...props} />}
        {tab === 'ortho' && <OrthoTab {...props} />}
      </div>
    </div>
  )
}
