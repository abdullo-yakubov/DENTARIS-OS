/**
 * Numbers, money and dates in the interface language, never in the browser locale.
 * Intl data for Tajik is missing or wrong in several browsers: tg borrows the Russian number
 * and numeric date formats and takes month names from the project's own calendar dictionary.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { longDate } from '@/components/clock/format'

export function intlLocale(lang: string): 'ru-RU' | 'en-US' {
  return lang.startsWith('en') ? 'en-US' : 'ru-RU'
}

type When = string | number | Date

export function formatNumber(value: number, lang: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(intlLocale(lang), options).format(value)
}

export function formatMoney(value: number, lang: string): string {
  return formatNumber(value, lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** "25.12.2026" in ru and tg, "12/25/2026" in en. */
export function formatDate(value: When, lang: string): string {
  return new Intl.DateTimeFormat(intlLocale(lang), { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value))
}

export function formatDateTime(value: When, lang: string): string {
  return new Intl.DateTimeFormat(intlLocale(lang), {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value))
}

/** Day, month name and year of the local calendar day. */
export function formatLongDate(value: When, lang: string): string {
  const d = new Date(value)
  return longDate({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() }, lang.startsWith('tg') ? 'tg' : intlLocale(lang))
}

/** The formatters bound to the current interface language. */
export function useFormat() {
  const { i18n } = useTranslation()
  const lang = i18n.language
  return useMemo(() => ({
    number: (v: number, options?: Intl.NumberFormatOptions) => formatNumber(v, lang, options),
    money: (v: number) => formatMoney(v, lang),
    date: (v: When) => formatDate(v, lang),
    dateTime: (v: When) => formatDateTime(v, lang),
    longDate: (v: When) => formatLongDate(v, lang),
  }), [lang])
}
