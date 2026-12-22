import * as DM from '@radix-ui/react-dropdown-menu'
import { CalendarDays, ChevronDown, Command, LayoutDashboard, Languages, LogOut, Menu, Monitor, Moon, ScrollText, Settings, ShieldCheck, Sun, UserCog, Users, X, Boxes, Hourglass, Wallet, Wrench } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { LANGS } from '@/i18n'
import { P, useAuth } from '@/lib/auth'
import { useTheme, type ThemeMode } from '@/lib/theme'
import { cn, initials } from '@/lib/utils'
import { Button, Logo } from '../ui/primitives'
import { CommandPalette } from './CommandPalette'

const NAV = [
  { to: '/', key: 'dashboard', icon: LayoutDashboard, perm: null, end: true },
  { to: '/patients', key: 'patients', icon: Users, perm: P.patientsRead },
  { to: '/schedule', key: 'schedule', icon: CalendarDays, perm: P.appointmentsRead },
  { to: '/waitlist', key: 'waitlist', icon: Hourglass, perm: P.appointmentsRead },
  { to: '/cash', key: 'cash', icon: Wallet, perm: P.financeRead },
  { to: '/operations', key: 'operations', icon: Wrench, perm: P.inventoryRead },
  { to: '/inventory', key: 'inventory', icon: Boxes, perm: P.inventoryRead },
  { to: '/users', key: 'users', icon: UserCog, perm: P.usersManage },
  { to: '/settings', key: 'settings', icon: Settings, perm: P.clinicManage },
  { to: '/audit', key: 'audit', icon: ScrollText, perm: P.auditRead },
  { to: '/security', key: 'security', icon: ShieldCheck, perm: null },
] as const

const menuItem = 'flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-surface-2'

function Menu_({ trigger, children, label }: { trigger: ReactNode; children: ReactNode; label: string }) {
  return (
    <DM.Root>
      <DM.Trigger asChild><Button variant="ghost" size="icon" aria-label={label}>{trigger}</Button></DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={6} className="animate-fade-in z-50 min-w-44 rounded-lg border border-line bg-surface p-1 shadow-card">{children}</DM.Content>
      </DM.Portal>
    </DM.Root>
  )
}

export function AppShell() {
  const { t, i18n } = useTranslation()
  const { user, can, logout } = useAuth()
  const { mode, setMode } = useTheme()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [palette, setPalette] = useState(false)

  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p) } }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  const links = NAV.filter((n) => !n.perm || can(n.perm))
  const themeIcon = mode === 'dark' ? <Moon size={18} /> : mode === 'light' ? <Sun size={18} /> : <Monitor size={18} />

  const sidebar = (
    <nav aria-label={t('common.menu')} className="flex h-full flex-col gap-1 p-3">
      <div className="mb-4 flex items-center justify-between px-2 pt-2 text-white"><Logo /></div>
      {links.map(({ to, key, icon: Icon, ...rest }) => (
        <NavLink key={to} to={to} end={'end' in rest} onClick={() => setOpen(false)}
          className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition', isActive ? 'bg-teal-500/20 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white')}>
          <Icon size={18} aria-hidden /> {t(`nav.${key}`)}
        </NavLink>
      ))}
      <div className="mt-auto rounded-lg bg-white/5 p-3 text-xs text-white/60">DENTALIS OS ORIGINS v1.0.0</div>
    </nav>
  )

  return (
    <div className="flex h-full print:block print:h-auto">
      <a href="#main" className="sr-only z-[70] rounded bg-surface p-2 focus:not-sr-only focus:fixed focus:left-2 focus:top-2">{t('common.skipToContent')}</a>
      <aside className="hidden print:hidden w-64 shrink-0 bg-navy-900 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button aria-label={t('common.close')} className="absolute inset-0 bg-navy-950/60" onClick={() => setOpen(false)} />
          <aside className="animate-fade-in relative h-full w-72 bg-navy-900">
            <button aria-label={t('common.close')} className="absolute right-3 top-4 text-white/80" onClick={() => setOpen(false)}><X size={20} /></button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="print:hidden flex h-16 shrink-0 items-center gap-2 border-b border-line bg-surface/80 px-4 backdrop-blur">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t('common.openMenu')} onClick={() => setOpen(true)}><Menu size={20} /></Button>
          <button onClick={() => setPalette(true)} className="flex h-10 max-w-md flex-1 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-sm text-muted hover:border-accent">
            <Command size={16} aria-hidden /> <span className="truncate">{t('common.commandHint')}</span>
            <kbd className="ml-auto hidden rounded border border-line px-1.5 text-xs sm:inline">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-1">
            <Menu_ label={t('common.language')} trigger={<Languages size={18} />}>
              {LANGS.map((l) => <DM.Item key={l.code} className={cn(menuItem, i18n.language === l.code && 'font-semibold text-brand')} onSelect={() => void i18n.changeLanguage(l.code)}>{l.label}</DM.Item>)}
            </Menu_>
            <Menu_ label={t('common.theme')} trigger={themeIcon}>
              {([['light', Sun], ['dark', Moon], ['system', Monitor]] as const).map(([m, Icon]) => (
                <DM.Item key={m} className={cn(menuItem, mode === m && 'font-semibold text-brand')} onSelect={() => setMode(m as ThemeMode)}><Icon size={16} /> {t(`common.${m}`)}</DM.Item>
              ))}
            </Menu_>
            <DM.Root>
              <DM.Trigger className="ml-1 flex items-center gap-2 rounded-lg p-1.5 hover:bg-surface-2" aria-label={user?.fullName}>
                <span className="grid h-8 w-8 place-items-center rounded-full bg-brand text-xs font-semibold text-brand-fg">{initials(user?.fullName ?? '')}</span>
                <span className="hidden text-left text-sm leading-tight md:block"><span className="block font-medium">{user?.fullName}</span><span className="block text-xs text-muted">{user?.roles.map((r) => t(`users.roles.${r}`)).join(', ')}</span></span>
                <ChevronDown size={14} className="hidden text-muted md:block" aria-hidden />
              </DM.Trigger>
              <DM.Portal>
                <DM.Content align="end" sideOffset={6} className="animate-fade-in z-50 min-w-44 rounded-lg border border-line bg-surface p-1 shadow-card">
                  <DM.Item className={menuItem} onSelect={() => void logout().then(() => nav('/login'))}><LogOut size={16} /> {t('common.logout')}</DM.Item>
                </DM.Content>
              </DM.Portal>
            </DM.Root>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto print:overflow-visible print:p-0 p-4 sm:p-6 lg:p-8"><div className="mx-auto max-w-6xl"><Outlet /></div></main>
      </div>
      <CommandPalette open={palette} onOpenChange={setPalette} links={links.map((l) => ({ to: l.to, label: t(`nav.${l.key}`) }))} />
    </div>
  )
}
