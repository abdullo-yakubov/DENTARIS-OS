import {
  BellRing, Boxes, CalendarCheckIcon, CalendarDays, ClipboardCheck, CoinsIcon, FileSignatureIcon, GraduationCap, Hourglass, LayoutDashboard, QueueIcon, ScrollText, Settings, ShieldCheck, TrendIcon,
  UserCog, Users, Wallet, Wrench, type LucideIcon,
} from '@/components/icons'
import { P } from '@/lib/auth'

export const GROUPS = ['day', 'resources', 'control'] as const

export interface NavItem {
  to: string
  /** Key in the `nav` namespace. */
  key: string
  icon: LucideIcon
  /** `null`: every signed-in person. */
  perm: string | null
  group: (typeof GROUPS)[number]
  end?: boolean
}

export const NAV: readonly NavItem[] = [
  { to: '/', key: 'dashboard', icon: LayoutDashboard, perm: null, end: true, group: 'day' },
  { to: '/tasks', key: 'tasks', icon: ClipboardCheck, perm: null, group: 'day' },
  { to: '/schedule', key: 'schedule', icon: CalendarDays, perm: P.appointmentsRead, group: 'day' },
  { to: '/queue', key: 'queue', icon: QueueIcon, perm: P.appointmentsRead, group: 'day' },
  { to: '/booking', key: 'booking', icon: CalendarCheckIcon, perm: P.appointmentsRead, group: 'day' },
  { to: '/waitlist', key: 'waitlist', icon: Hourglass, perm: P.appointmentsRead, group: 'day' },
  { to: '/messages', key: 'messages', icon: BellRing, perm: P.appointmentsRead, group: 'day' },
  { to: '/patients', key: 'patients', icon: Users, perm: P.patientsRead, group: 'day' },
  { to: '/cash', key: 'cash', icon: Wallet, perm: P.financeRead, group: 'resources' },
  { to: '/payroll', key: 'payroll', icon: CoinsIcon, perm: P.payrollRead, group: 'resources' },
  { to: '/inventory', key: 'inventory', icon: Boxes, perm: P.inventoryRead, group: 'resources' },
  { to: '/operations', key: 'operations', icon: Wrench, perm: P.inventoryRead, group: 'resources' },
  { to: '/reports', key: 'reports', icon: TrendIcon, perm: null, group: 'control' },
  { to: '/users', key: 'users', icon: UserCog, perm: P.usersManage, group: 'control' },
  { to: '/settings', key: 'settings', icon: Settings, perm: P.clinicManage, group: 'control' },
  { to: '/documents', key: 'documents', icon: FileSignatureIcon, perm: P.patientsRead, group: 'control' },
  { to: '/audit', key: 'audit', icon: ScrollText, perm: P.auditRead, group: 'control' },
  { to: '/education', key: 'education', icon: GraduationCap, perm: null, group: 'control' },
  { to: '/security', key: 'security', icon: ShieldCheck, perm: null, group: 'control' },
]
