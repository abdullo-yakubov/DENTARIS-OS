import { useTranslation } from 'react-i18next'
import { EducationPlayer } from './EducationPlayer'

export function EducationPage() {
  const { t } = useTranslation()
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t('education.title')}</h1>
      <p className="text-sm text-muted">{t('education.intro')}</p>
      <EducationPlayer />
    </div>
  )
}
