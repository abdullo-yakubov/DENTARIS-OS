import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { en } from './en'
import { ru } from './ru'
import { tg } from './tg'

export const LANGS = [{ code: 'ru', label: 'Русский' }, { code: 'tg', label: 'Тоҷикӣ' }, { code: 'en', label: 'English' }] as const
const KEY = 'dentalis.lang'

void i18n.use(initReactI18next).init({
  resources: { ru: { translation: ru }, tg: { translation: tg }, en: { translation: en } },
  lng: localStorage.getItem(KEY) ?? 'ru',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})
i18n.on('languageChanged', (l) => { localStorage.setItem(KEY, l); document.documentElement.lang = l })
document.documentElement.lang = i18n.language

export default i18n
