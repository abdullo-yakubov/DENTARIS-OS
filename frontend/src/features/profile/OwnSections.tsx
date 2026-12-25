import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  Boxes, CalendarCheckIcon, CalendarDays, Check, CoinsIcon, Hourglass, LayoutDashboard, ScrollText, Settings, UserCog, Users, Wallet, type LucideIcon,
} from '@/components/icons'
import { Button, Card } from '@/components/ui/primitives'
import { P, useAuth } from '@/lib/auth'
import { groupPermissions, ROLE_SHORTCUTS, type ProfileRole, type ShortcutKey } from './layout'

const SHORTCUTS: Record<ShortcutKey, { to: string; icon: LucideIcon; permission: string }> = {
  analytics: { to: '/', icon: LayoutDashboard, permission: P.financeRead },
  people: { to: '/users', icon: UserCog, permission: P.usersManage },
  settings: { to: '/settings', icon: Settings, permission: P.clinicManage },
  payroll: { to: '/payroll', icon: CoinsIcon, permission: P.payrollRead },
  cash: { to: '/cash', icon: Wallet, permission: P.financeRead },
  audit: { to: '/audit', icon: ScrollText, permission: P.auditRead },
  booking: { to: '/booking', icon: CalendarCheckIcon, permission: P.appointmentsRead },
  myDay: { to: '/schedule', icon: CalendarDays, permission: P.appointmentsRead },
  patients: { to: '/patients', icon: Users, permission: P.patientsRead },
  schedule: { to: '/schedule', icon: CalendarDays, permission: P.appointmentsRead },
  waitlist: { to: '/waitlist', icon: Hourglass, permission: P.appointmentsRead },
  inventory: { to: '/inventory', icon: Boxes, permission: P.inventoryRead },
}

/** Quick links: the role sets the order, permissions decide what is shown. */
export function Shortcuts({ role }: { role: ProfileRole | null }) {
  const { t } = useTranslation()
  const { can } = useAuth()
  const links = ROLE_SHORTCUTS[role ?? 'Receptionist'].filter((key) => can(SHORTCUTS[key].permission))
  if (!links.length) return null
  return (
    <Card className="p-5">
      <h2 className="mb-3 font-semibold">{t('profile.shortcuts')}</h2>
      <div className="flex flex-wrap gap-2">
        {links.map((key) => {
          const { to, icon: Icon } = SHORTCUTS[key]
          return <Button key={key} asChild variant="secondary" className="h-11"><Link to={to}><Icon size={16} /> {t(`profile.links.${key}`)}</Link></Button>
        })}
      </div>
    </Card>
  )
}

export function Capabilities({ permissions }: { permissions: string[] }) {
  const { t } = useTranslation()
  return (
    <Card className="p-5">
      <h2 className="mb-3 font-semibold">{t('profile.capabilities')}</h2>
      {permissions.length === 0 ? <p className="text-sm text-muted">{t('profile.noCapabilities')}</p> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {groupPermissions(permissions).map((group) => (
            <section key={group.area}>
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{t(`profile.areas.${group.area}`)}</h3>
              <ul className="space-y-1.5 text-sm">
                {group.permissions.map((p) => (
                  <li key={p} className="flex items-start gap-2"><Check size={16} className="mt-0.5 shrink-0 text-success" /> {t(`profile.can.${p.replace('.', '_')}`, p)}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Card>
  )
}
