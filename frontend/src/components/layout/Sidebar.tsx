import { useEffect, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, useLocation } from 'react-router-dom'
import { BRAND } from '@/lib/brand'
import { cn } from '@/lib/utils'
import { Logo } from '../brand/Logo'
import { GROUPS, type NavItem } from './nav'

/** The grouped menu; the desktop column and the mobile drawer both render it. */
export function Sidebar({ links, counts, onNavigate }: { links: NavItem[]; counts?: Record<string, number>; onNavigate?: () => void }) {
  const { t } = useTranslation()
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  // A long menu scrolls: keep the current page in view, also after opening it by link or from the command palette.
  useEffect(() => { list.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' }) }, [pathname, links.length])
  const groups = GROUPS.map((group) => ({ group, items: links.filter((l) => l.group === group) })).filter((g) => g.items.length > 0)

  return (
    <nav aria-label={t('common.menu')} className="flex h-full min-h-0 flex-col p-3">
      <div className="mb-4 flex shrink-0 items-center justify-between px-2 pt-2 text-white"><Logo /></div>
      <div ref={list} className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-1 py-1">
        {groups.map(({ group, items }) => (
          <section key={group} aria-labelledby={`${id}-${group}`}>
            <h2 id={`${id}-${group}`} className="px-3 pb-1 text-xs font-medium text-white/60">{t(`shell.${group}`)}</h2>
            <ul className="space-y-0.5">
              {items.map(({ to, key, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink to={to} end={end} onClick={onNavigate}
                    className={({ isActive }) => cn(
                      'flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition lg:min-h-10',
                      isActive ? 'bg-teal-500/20 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white',
                    )}>
                    <Icon size={18} className="shrink-0" aria-hidden /> {t(`nav.${key}`)}
                    {!!counts?.[to] && (
                      <span className="ml-auto min-w-6 rounded-full bg-white px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums text-navy-900">
                        {counts[to]}<span className="sr-only"> {t('shell.waiting')}</span>
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="mt-3 shrink-0 rounded-lg bg-white/5 p-3 text-xs text-white/60">{BRAND.name} {BRAND.suffix} · {BRAND.version}</div>
    </nav>
  )
}
