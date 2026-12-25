import { useTranslation } from 'react-i18next'
import { Boxes, Plus } from '@/components/icons'
import { Button, Card } from '@/components/ui/primitives'

/** First visit: what the page will do and the one step that starts it. */
export function EmptyStock({ onAdd }: { onAdd: (() => void) | null }) {
  const { t } = useTranslation()
  return (
    <Card className="p-5 sm:p-8">
      <div className="mx-auto max-w-2xl animate-fade-in">
        <span className="icon-chip"><Boxes size={18} /></span>
        <h2 className="mt-3 text-lg font-semibold">{t('stock.start.title')}</h2>
        <p className="mt-1 text-sm text-muted">{t('stock.start.hint')}</p>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {(['step1', 'step2', 'step3'] as const).map((step, i) => (
            <li key={step} className="rounded-lg border border-line bg-surface-2 p-3 text-sm">
              <span className="block text-2xl font-semibold tabular-nums text-brand">{i + 1}</span>
              {t(`stock.start.${step}`)}
            </li>))}
        </ol>
        {onAdd
          ? <Button className="mt-4 min-h-11" onClick={onAdd}><Plus size={16} /> {t('stock.start.add')}</Button>
          : <p className="mt-4 text-sm text-muted">{t('stock.start.noRights')}</p>}
      </div>
    </Card>
  )
}
