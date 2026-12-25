import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, PageHeader } from '@/components/ui/primitives'
import { ConsentPanel } from './ConsentPanel'
import { Outbox } from './Outbox'
import { SettingsPanel } from './SettingsPanel'

const TABS = ['outbox', 'consent', 'templates'] as const

export function MessagesPage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<(typeof TABS)[number]>('outbox')
  return (
    <>
      <PageHeader title={t('messages.title')} subtitle={t('messages.subtitle')} />
      <p className="mb-4 rounded-card border border-line bg-surface-2 p-3 text-sm">{t('messages.notConnected')}</p>
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((id) => (
          <Button key={id} type="button" variant={tab === id ? 'primary' : 'secondary'} className="min-h-11" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {t(`messages.tabs.${id}`)}
          </Button>
        ))}
      </div>
      {tab === 'outbox' ? <Outbox /> : tab === 'consent' ? <ConsentPanel /> : <SettingsPanel />}
    </>
  )
}
