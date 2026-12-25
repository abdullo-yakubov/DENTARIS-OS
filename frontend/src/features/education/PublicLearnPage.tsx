import { useTranslation } from 'react-i18next'
import { LANGS, pickLanguage } from '@/i18n'
import { cn } from '@/lib/utils'
import { EducationPage } from './EducationPage'

export function PublicLearnPage() {
  const { t, i18n } = useTranslation()
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-5">
        <div role="group" aria-label={t('education.language')} className="flex justify-end gap-1">
          {LANGS.map((l) => (
            <button key={l.code} type="button" lang={l.code} aria-label={l.label} aria-pressed={i18n.language === l.code}
              className={cn('h-9 min-w-11 rounded-lg border px-2 text-sm uppercase', i18n.language === l.code ? 'border-accent bg-accent/15 font-semibold' : 'border-line text-muted hover:bg-surface-2')}
              onClick={() => void pickLanguage(l.code)}>{l.code}</button>
          ))}
        </div>
        <EducationPage />
      </main>
    </div>
  )
}
