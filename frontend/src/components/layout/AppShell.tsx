import * as D from '@radix-ui/react-dialog'
import * as DM from '@radix-ui/react-dropdown-menu'
import { ChevronDown, Command, Languages, LogOut, Menu, Monitor, Moon, ShieldCheck, Sun, User, Volume2, VolumeOff, X } from '@/components/icons'
import { useQuery } from '@tanstack/react-query'
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Outlet, useNavigate } from 'react-router-dom'
import { LANGS, pickLanguage } from '@/i18n'
import { get } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import { MfaGate } from '@/features/auth/MfaGate'
import { useAttentionCue } from '@/features/queue/useAttentionCue'
import { useTheme, type ThemeMode } from '@/lib/theme'
import { cn, initials } from '@/lib/utils'
import { Button, Skeleton } from '../ui/primitives'
import { CommandPalette } from './CommandPalette'
import { NAV } from './nav'
import { Sidebar } from './Sidebar'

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
  const drawer = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p) } }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  // The drawer is modal: it must not stay open (and trap focus) once the desktop sidebar takes over.
  useEffect(() => {
    const desktop = window.matchMedia?.('(min-width: 64rem)')
    if (!desktop) return
    const on = () => { if (desktop.matches) setOpen(false) }
    desktop.addEventListener('change', on)
    return () => desktop.removeEventListener('change', on)
  }, [])

  const seesBooking = can(P.appointmentsRead)
  const bookings = useQuery({
    queryKey: ['booking', 'count'], enabled: seesBooking, refetchInterval: 60_000, queryFn: () => get<{ new: number }>('/api/booking/requests/count'),
  })
  const queue = useQuery({
    queryKey: ['queue', 'waiting-count'], enabled: seesBooking, refetchInterval: 60_000,
    queryFn: async () => (await get<{ tickets: { state: string }[] }>('/api/queue')).tickets.filter((x) => x.state === 'Waiting').length,
  })
  const tasks = useQuery({ queryKey: ['tasks', 'count'], refetchInterval: 60_000, queryFn: () => get<{ count: number }>('/api/tasks/count') })
  const cue = useAttentionCue(bookings.data?.new, queue.data)
  const counts = { '/booking': seesBooking ? bookings.data?.new ?? 0 : 0, '/queue': seesBooking ? queue.data ?? 0 : 0, '/tasks': tasks.data?.count ?? 0 }

  const links = NAV.filter((n) => !n.perm || can(n.perm))
  const themeIcon = mode === 'dark' ? <Moon size={18} /> : mode === 'light' ? <Sun size={18} /> : <Monitor size={18} />

  return (
    <div className="flex h-full print:block print:h-auto">
      <a href="#main" className="sr-only z-[70] rounded bg-surface p-2 focus:not-sr-only focus:fixed focus:left-2 focus:top-2">{t('common.skipToContent')}</a>
      <aside className="hidden w-64 shrink-0 bg-navy-900 print:hidden lg:block">
        <Sidebar links={links} counts={counts} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="print:hidden flex h-16 shrink-0 items-center gap-2 border-b border-line bg-surface/80 px-4 backdrop-blur">
          <D.Root open={open} onOpenChange={setOpen}>
            <D.Trigger asChild>
              <Button variant="ghost" size="icon" className="h-11 w-11 lg:hidden" aria-label={t('common.openMenu')}><Menu size={20} /></Button>
            </D.Trigger>
            <D.Portal>
              <D.Overlay className="fixed inset-0 z-40 bg-navy-950/60 lg:hidden" />
              <D.Content ref={drawer} aria-describedby={undefined}
                className="animate-fade-in fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-navy-900 focus:outline-none lg:hidden"
                onOpenAutoFocus={(e) => {
                  // Start at the current page, which also scrolls it into view in a long menu.
                  const current = drawer.current?.querySelector<HTMLElement>('[aria-current="page"]')
                  if (current) { e.preventDefault(); current.focus() }
                }}>
                <D.Title className="sr-only">{t('common.menu')}</D.Title>
                <D.Close aria-label={t('common.close')} className="absolute right-2 top-3 z-10 grid h-11 w-11 place-items-center rounded-lg text-white/80 hover:bg-white/10"><X size={20} /></D.Close>
                <Sidebar links={links} counts={counts} onNavigate={() => setOpen(false)} />
              </D.Content>
            </D.Portal>
          </D.Root>
          <button onClick={() => setPalette(true)} className="flex h-10 min-w-0 max-w-md flex-1 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-sm text-muted hover:border-accent">
            <Command size={16} className="shrink-0" aria-hidden /> <span className="truncate">{t('common.commandHint')}</span>
            <kbd className="ml-auto hidden rounded border border-line px-1.5 text-xs sm:inline">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-1">
            {seesBooking && (
              <Button variant="ghost" size="icon" aria-pressed={cue.enabled} aria-label={t(cue.enabled ? 'queue.attention.on' : 'queue.attention.off')}
                title={t(cue.enabled ? 'queue.attention.on' : 'queue.attention.off')} onClick={() => cue.setEnabled(!cue.enabled)}>
                {cue.enabled ? <Volume2 size={18} /> : <VolumeOff size={18} />}
              </Button>
            )}
            <Menu_ label={t('common.language')} trigger={<Languages size={18} />}>
              {LANGS.map((l) => <DM.Item key={l.code} className={cn(menuItem, i18n.language === l.code && 'font-semibold text-brand')} onSelect={() => void pickLanguage(l.code)}>{l.label}</DM.Item>)}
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
                  <DM.Item className={menuItem} onSelect={() => void nav('/profile')}><User size={16} /> {t('shell.profile')}</DM.Item>
                  <DM.Item className={menuItem} onSelect={() => void nav('/security')}><ShieldCheck size={16} /> {t('nav.security')}</DM.Item>
                  <DM.Separator className="my-1 h-px bg-line" />
                  <DM.Item className={menuItem} onSelect={() => void logout().then(() => nav('/login'))}><LogOut size={16} /> {t('common.logout')}</DM.Item>
                </DM.Content>
              </DM.Portal>
            </DM.Root>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto print:overflow-visible print:p-0 p-4 sm:p-6 lg:p-8"><div className="mx-auto max-w-7xl"><MfaGate /><Suspense fallback={<Skeleton className="h-40" />}><Outlet /></Suspense></div></main>
      </div>
      <CommandPalette open={palette} onOpenChange={setPalette} links={links.map((l) => ({ to: l.to, label: t(`nav.${l.key}`) }))} />
    </div>
  )
}
