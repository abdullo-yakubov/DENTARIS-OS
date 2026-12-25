import * as D from '@radix-ui/react-dialog'
import { X } from '@/components/icons'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export function Modal({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-navy-950/60 backdrop-blur-sm" />
        <D.Content className="animate-fade-in fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(92vw,34rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card border border-line bg-surface p-6 shadow-card focus:outline-none">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <D.Title className="text-lg font-semibold">{title}</D.Title>
              <D.Description className={description ? 'mt-1 text-sm text-muted' : 'sr-only'}>{description ?? title}</D.Description>
            </div>
            <D.Close aria-label={t('common.close')} className="rounded-md p-1.5 text-muted hover:bg-surface-2"><X size={18} /></D.Close>
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}
