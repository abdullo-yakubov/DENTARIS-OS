import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { applyProfileLanguage, hasPickedLanguage } from '@/i18n'
import { ApiError, get, onUnauthorized, post, resetCsrf } from './api'
import type { CurrentUser } from './types'

interface AuthValue {
  user: CurrentUser | null
  loading: boolean
  can: (permission: string) => boolean
  login: (email: string, password: string) => Promise<{ requiresTwoFactor: boolean }>
  loginTwoFactor: (input: { code?: string; recoveryCode?: string }) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<unknown>
}
const Ctx = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const languageAppliedFor = useRef<string | null>(null)
  const q = useQuery({
    queryKey: ['me'],
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      let user: CurrentUser
      try { user = await get<CurrentUser>('/api/auth/me') } catch (e) {
        if (!(e instanceof ApiError && e.status === 401)) throw e
        languageAppliedFor.current = null
        return null
      }
      // Before the user is published, so the first screen is already in the profile language.
      if (languageAppliedFor.current !== user.id && !hasPickedLanguage()) {
        try {
          await applyProfileLanguage((await get<{ language?: string | null }>('/api/profile')).language)
          languageAppliedFor.current = user.id
        } catch { /* the language is a convenience: sign-in must not fail with it */ }
      }
      return user
    },
  })
  useEffect(() => { onUnauthorized(() => { qc.setQueryData(['me'], null) }) }, [qc])
  const value = useMemo<AuthValue>(() => ({
    user: q.data ?? null,
    loading: q.isLoading,
    can: (p) => !!q.data?.permissions.includes(p),
    login: async (email, password) => {
      const r = await post<{ requiresTwoFactor?: boolean }>('/api/auth/login', { email, password })
      if (r?.requiresTwoFactor) return { requiresTwoFactor: true }
      resetCsrf()
      await qc.invalidateQueries({ queryKey: ['me'] })
      return { requiresTwoFactor: false }
    },
    loginTwoFactor: async (input) => {
      await post('/api/auth/login/2fa', input)
      resetCsrf()
      await qc.invalidateQueries({ queryKey: ['me'] })
    },
    logout: async () => {
      await post('/api/auth/logout').catch(() => undefined)
      resetCsrf()
      languageAppliedFor.current = null
      qc.clear()
      qc.setQueryData(['me'], null)
    },
    refresh: () => qc.invalidateQueries({ queryKey: ['me'] }),
  }), [q.data, q.isLoading, qc])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('AuthProvider missing')
  return v
}

export const P = {
  patientsRead: 'patients.read', patientsWrite: 'patients.write', appointmentsRead: 'appointments.read',
  appointmentsWrite: 'appointments.write', clinicalRead: 'clinical.read', clinicalWrite: 'clinical.write', usersManage: 'users.manage', clinicManage: 'clinic.manage', auditRead: 'audit.read',
  financeRead: 'finance.read', financeWrite: 'finance.write', inventoryRead: 'inventory.read', inventoryWrite: 'inventory.write',
  payrollRead: 'payroll.read', payrollManage: 'payroll.manage', patientsMerge: 'patients.merge', aiUse: 'ai.use',
} as const
