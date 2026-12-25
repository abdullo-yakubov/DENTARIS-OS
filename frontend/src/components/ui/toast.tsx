import { CheckCircle2, XCircle } from '@/components/icons'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

type Toast = { id: number; kind: 'success' | 'error'; text: string }
const Ctx = createContext<{ success: (t: string) => void; error: (t: string) => void } | null>(null)
let seq = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++seq
    setItems((l) => [...l, { id, kind, text }])
    setTimeout(() => setItems((l) => l.filter((x) => x.id !== id)), 5000)
  }, [])
  const value = useMemo(() => ({ success: (t: string) => push('success', t), error: (t: string) => push('error', t) }), [push])
  return (
    <Ctx.Provider value={value}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,22rem)] flex-col gap-2">
        {items.map((i) => (
          <div key={i.id} className="animate-fade-in pointer-events-auto flex items-start gap-2 rounded-lg border border-line bg-surface p-3 text-sm shadow-card">
            {i.kind === 'success' ? <CheckCircle2 size={18} className="mt-0.5 text-success" aria-hidden /> : <XCircle size={18} className="mt-0.5 text-danger" aria-hidden />}
            <span>{i.text}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
export function useToast() {
  const v = useContext(Ctx)
  if (!v) throw new Error('ToastProvider missing')
  return v
}
