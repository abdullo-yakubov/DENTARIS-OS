import { useQuery } from '@tanstack/react-query'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { Skeleton } from '@/components/ui/primitives'
import { AuditPage } from '@/features/admin/AuditPage'
import { SecurityPage } from '@/features/auth/SecurityPage'
import { SettingsPage } from '@/features/admin/SettingsPage'
import { UsersPage } from '@/features/admin/UsersPage'
import { LoginPage, SetupPage } from '@/features/auth/AuthPages'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { WaitlistPage } from '@/features/waitlist/WaitlistPage'
import { ZReportPage } from '@/features/finance/ZReportPage'
import { CashPage } from '@/features/finance/CashPage'
import { OperationsPage } from '@/features/inventory/OperationsPage'
import { InventoryPage } from '@/features/inventory/InventoryPage'
import { PatientDetailPage } from '@/features/patients/PatientDetailPage'
import { PatientsPage } from '@/features/patients/PatientsPage'
import { SchedulePage } from '@/features/schedule/SchedulePage'
import { get } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import type { SetupStatus } from '@/lib/types'

function Splash() { return <div className="p-8"><Skeleton className="h-40" /></div> }

function Protected() {
  const { user, loading } = useAuth()
  const loc = useLocation()
  const setup = useQuery({ queryKey: ['setup-status'], queryFn: () => get<SetupStatus>('/api/setup/status'), enabled: !loading && !user })
  if (loading || (!user && setup.isLoading)) return <Splash />
  if (!user) return <Navigate to={setup.data && !setup.data.initialized ? '/setup' : '/login'} replace state={{ from: loc.pathname }} />
  return <AppShell />
}

function Require({ perm }: { perm: string }) {
  const { can } = useAuth()
  return can(perm) ? <Outlet /> : <Navigate to="/" replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/setup" element={<SetupPage />} />
      <Route element={<Protected />}>
        <Route index element={<DashboardPage />} />
        <Route element={<Require perm={P.patientsRead} />}>
          <Route path="patients" element={<PatientsPage />} />
          <Route path="patients/:id" element={<PatientDetailPage />} />
        </Route>
        <Route element={<Require perm={P.appointmentsRead} />}><Route path="schedule" element={<SchedulePage />} /></Route>
        <Route element={<Require perm={P.usersManage} />}><Route path="users" element={<UsersPage />} /></Route>
        <Route element={<Require perm={P.clinicManage} />}><Route path="settings" element={<SettingsPage />} /></Route>
        <Route element={<Require perm={P.auditRead} />}><Route path="audit" element={<AuditPage />} /></Route>
        <Route element={<Require perm={P.appointmentsRead} />}><Route path="waitlist" element={<WaitlistPage />} /></Route>
        <Route element={<Require perm={P.financeRead} />}><Route path="cash" element={<CashPage />} /><Route path="cash/shifts/:id/print" element={<ZReportPage />} /></Route>
        <Route element={<Require perm={P.inventoryRead} />}><Route path="operations" element={<OperationsPage />} /></Route>
        <Route element={<Require perm={P.inventoryRead} />}><Route path="inventory" element={<InventoryPage />} /></Route>
        <Route path="security" element={<SecurityPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
