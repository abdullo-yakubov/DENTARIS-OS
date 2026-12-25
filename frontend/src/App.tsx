import { lazy, Suspense, type ComponentType } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { Skeleton } from '@/components/ui/primitives'
import { LoginPage, SetupPage } from '@/features/auth/AuthPages'
import { get } from '@/lib/api'
import { P, useAuth } from '@/lib/auth'
import type { SetupStatus } from '@/lib/types'

/** Every section is its own chunk: the sign-in and public booking pages must not download charts and 3D. */
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(async () => ({ default: (await load())[name] as ComponentType }))
}

const AuditPage = page(() => import('@/features/admin/AuditPage'), 'AuditPage')
const SecurityPage = page(() => import('@/features/auth/SecurityPage'), 'SecurityPage')
const EducationPage = page(() => import('@/features/education/EducationPage'), 'EducationPage')
const PublicLearnPage = page(() => import('@/features/education/PublicLearnPage'), 'PublicLearnPage')
const SettingsPage = page(() => import('@/features/admin/SettingsPage'), 'SettingsPage')
const UsersPage = page(() => import('@/features/admin/UsersPage'), 'UsersPage')
const BookingPage = page(() => import('@/features/booking/BookingPage'), 'BookingPage')
const PublicBookingPage = page(() => import('@/features/booking/PublicBookingPage'), 'PublicBookingPage')
const DashboardPage = page(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage')
const WaitlistPage = page(() => import('@/features/waitlist/WaitlistPage'), 'WaitlistPage')
const ZReportPage = page(() => import('@/features/finance/ZReportPage'), 'ZReportPage')
const CashPage = page(() => import('@/features/finance/CashPage'), 'CashPage')
const OperationsPage = page(() => import('@/features/inventory/OperationsPage'), 'OperationsPage')
const InventoryPage = page(() => import('@/features/inventory/InventoryPage'), 'InventoryPage')
const PatientDetailPage = page(() => import('@/features/patients/PatientDetailPage'), 'PatientDetailPage')
const PatientsPage = page(() => import('@/features/patients/PatientsPage'), 'PatientsPage')
const DocumentPrintPage = page(() => import('@/features/documents/DocumentPrintPage'), 'DocumentPrintPage')
const TemplatesPage = page(() => import('@/features/documents/TemplatesPage'), 'TemplatesPage')
const PayrollPage = page(() => import('@/features/payroll/PayrollPage'), 'PayrollPage')
const PayrollRunPage = page(() => import('@/features/payroll/PayrollRunPage'), 'PayrollRunPage')
const ProfilePage = page(() => import('@/features/profile/ProfilePage'), 'ProfilePage')
const SchedulePage = page(() => import('@/features/schedule/SchedulePage'), 'SchedulePage')

const QueuePage = page(() => import('@/features/queue/QueuePage'), 'QueuePage')
const PublicBoardPage = page(() => import('@/features/queue/PublicBoardPage'), 'PublicBoardPage')
const MessagesPage = page(() => import('@/features/messages/MessagesPage'), 'MessagesPage')
const ReportsPage = page(() => import('@/features/reports/ReportsPage'), 'ReportsPage')
const MergePage = page(() => import('@/features/patients/MergePage'), 'MergePage')
const TasksPage = page(() => import('@/features/tasks/TasksPage'), 'TasksPage')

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
    <Suspense fallback={<Splash />}><Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/setup" element={<SetupPage />} />
      <Route path="/book/:slug" element={<PublicBookingPage />} />
      <Route path="/board/:token" element={<PublicBoardPage />} />
      <Route path="/learn" element={<PublicLearnPage />} />
      <Route element={<Protected />}>
        <Route index element={<DashboardPage />} />
        <Route element={<Require perm={P.patientsRead} />}>
          <Route path="patients" element={<PatientsPage />} />
          <Route path="patients/:id" element={<PatientDetailPage />} />
        </Route>
        <Route element={<Require perm={P.appointmentsRead} />}><Route path="schedule" element={<SchedulePage />} /></Route>
        <Route element={<Require perm={P.usersManage} />}><Route path="users" element={<UsersPage />} /><Route path="users/:id" element={<ProfilePage />} /></Route>
        <Route element={<Require perm={P.patientsMerge} />}><Route path="patients/merge" element={<MergePage />} /></Route>
        <Route element={<Require perm={P.appointmentsRead} />}><Route path="queue" element={<QueuePage />} /><Route path="messages" element={<MessagesPage />} /></Route>
        <Route path="reports" element={<ReportsPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="education" element={<EducationPage />} />
        <Route element={<Require perm={P.clinicManage} />}><Route path="settings" element={<SettingsPage />} /></Route>
        <Route element={<Require perm={P.auditRead} />}><Route path="audit" element={<AuditPage />} /></Route>
        <Route element={<Require perm={P.appointmentsRead} />}><Route path="waitlist" element={<WaitlistPage />} /></Route>
        <Route element={<Require perm={P.appointmentsRead} />}><Route path="booking" element={<BookingPage />} /></Route>
        <Route element={<Require perm={P.financeRead} />}><Route path="cash" element={<CashPage />} /><Route path="cash/shifts/:id/print" element={<ZReportPage />} /></Route>
        <Route element={<Require perm={P.inventoryRead} />}><Route path="operations" element={<OperationsPage />} /></Route>
        <Route element={<Require perm={P.inventoryRead} />}><Route path="inventory" element={<InventoryPage />} /></Route>
        <Route element={<Require perm={P.payrollRead} />}><Route path="payroll" element={<PayrollPage />} /><Route path="payroll/:id" element={<PayrollRunPage />} /></Route>
        <Route element={<Require perm={P.patientsRead} />}><Route path="documents" element={<TemplatesPage />} /><Route path="documents/:id/print" element={<DocumentPrintPage />} /></Route>
        <Route path="profile" element={<ProfilePage />} />
        <Route path="security" element={<SecurityPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes></Suspense>
  )
}
