import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { en } from './en'
import { ru } from './ru'
import { tg } from './tg'

export const LANGS = [{ code: 'ru', label: 'Русский' }, { code: 'tg', label: 'Тоҷикӣ' }, { code: 'en', label: 'English' }] as const
const KEY = 'dentalis.lang'
/** Set when the person chose a language by hand in this browser session. */
const PICKED_KEY = 'dentalis.lang.picked'

export type LanguageCode = (typeof LANGS)[number]['code']

export const isLanguage = (code: unknown): code is LanguageCode => LANGS.some((l) => l.code === code)

/** One feature's texts. Every file in ./modules exports `messages`; each language holds the same top-level namespaces. */
export type Messages<T = Record<string, unknown>> = Record<LanguageCode, T>

const modules = Object.values(import.meta.glob<{ messages: Messages }>('./modules/*.ts', { eager: true }))
const merged = (code: keyof Messages, base: object) => ({ translation: Object.assign({}, base, ...modules.map((m) => m.messages[code])) })

void i18n.use(initReactI18next).init({
  resources: { ru: merged('ru', ru), tg: merged('tg', tg), en: merged('en', en) },
  lng: localStorage.getItem(KEY) ?? 'ru',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})
i18n.on('languageChanged', (l) => { localStorage.setItem(KEY, l); document.documentElement.lang = l })
document.documentElement.lang = i18n.language

/** A choice made by hand wins over the profile language until the browser session ends. */
export function pickLanguage(code: LanguageCode) {
  sessionStorage.setItem(PICKED_KEY, '1')
  return i18n.changeLanguage(code)
}

export const hasPickedLanguage = () => sessionStorage.getItem(PICKED_KEY) !== null

/** Applies the language saved in the user's profile. Unknown or empty values change nothing. */
export async function applyProfileLanguage(code: string | null | undefined) {
  if (!hasPickedLanguage() && isLanguage(code) && code !== i18n.language) await i18n.changeLanguage(code)
}

export default i18n
