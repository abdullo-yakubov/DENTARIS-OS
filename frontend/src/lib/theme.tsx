import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'
const KEY = 'dentalis.theme'
const Ctx = createContext<{ mode: ThemeMode; resolved: 'light' | 'dark'; setMode: (m: ThemeMode) => void } | null>(null)

const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(() => (localStorage.getItem(KEY) as ThemeMode) || 'system')
  const [sysDark, setSysDark] = useState(systemDark)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = () => setSysDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const resolved = mode === 'system' ? (sysDark ? 'dark' : 'light') : mode
  useEffect(() => { document.documentElement.classList.toggle('dark', resolved === 'dark') }, [resolved])
  const value = useMemo(() => ({
    mode, resolved,
    setMode: (m: ThemeMode) => { localStorage.setItem(KEY, m); setModeState(m) },
  }), [mode, resolved])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
export function useTheme() {
  const v = useContext(Ctx)
  if (!v) throw new Error('ThemeProvider missing')
  return v
}
