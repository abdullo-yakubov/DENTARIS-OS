import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { stepTab, type PatientTab } from './tabs'

const tabButton = (list: HTMLElement | null, tab: PatientTab) => list?.querySelector<HTMLButtonElement>(`#patient-tab-${tab}`)

/** Sticky tab bar with the keyboard behaviour of an ARIA tab list. */
export function PatientTabs({ tabs, active, onSelect }: { tabs: PatientTab[]; active: PatientTab; onSelect: (tab: PatientTab) => void }) {
  const { t } = useTranslation()
  const list = useRef<HTMLDivElement>(null)

  // A deep link may open a tab that is scrolled out of view on a phone.
  useEffect(() => {
    const el = tabButton(list.current, active)
    const box = list.current
    if (!el || !box) return
    if (el.offsetLeft < box.scrollLeft || el.offsetLeft + el.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = el.offsetLeft
  }, [active])

  return (
    // The negative offsets cancel the padding of the scrolling <main>.
    <div className="sticky -top-4 z-20 rounded-xl border border-line bg-surface/95 p-1 backdrop-blur sm:-top-6 lg:-top-8 print:hidden">
      <div ref={list} role="tablist" aria-label={t('patientCard.sections')} className="relative flex gap-1 overflow-x-auto">
        {tabs.map((tab) => (
          <button key={tab} type="button" role="tab" id={`patient-tab-${tab}`} aria-selected={tab === active}
            aria-controls={tab === active ? 'patient-panel' : undefined} tabIndex={tab === active ? 0 : -1}
            className={cn('h-11 shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-medium transition-colors',
              tab === active ? 'bg-brand/15 text-brand' : 'text-muted hover:bg-surface-2 hover:text-fg')}
            onClick={() => onSelect(tab)}
            onKeyDown={(e) => {
              const next = stepTab(e.key, tab, tabs)
              if (!next) return
              e.preventDefault()
              onSelect(next)
              tabButton(list.current, next)?.focus()
            }}>
            {t(`patientCard.tabs.${tab}`)}
          </button>
        ))}
      </div>
    </div>
  )
}
