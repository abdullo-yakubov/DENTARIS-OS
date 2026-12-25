/**
 * Calendar names. Intl data for Tajik is missing or wrong in several browsers, so tg uses its own dictionary;
 * ru and en use Intl. Input is wall-clock parts, so the formatters run in UTC and never shift the date.
 */
import type { ZonedParts } from './zone'

export const TG_WEEKDAYS = ['Якшанбе', 'Душанбе', 'Сешанбе', 'Чоршанбе', 'Панҷшанбе', 'Ҷумъа', 'Шанбе'] as const
export const TG_WEEKDAYS_SHORT = ['Яшб', 'Дшб', 'Сшб', 'Чшб', 'Пшб', 'Ҷмъ', 'Шнб'] as const
export const TG_MONTHS = ['Январ', 'Феврал', 'Март', 'Апрел', 'Май', 'Июн', 'Июл', 'Август', 'Сентябр', 'Октябр', 'Ноябр', 'Декабр'] as const

type DateParts = Pick<ZonedParts, 'year' | 'month' | 'day'>

const isTajik = (lang: string) => lang.startsWith('tg')
const utc = (p: DateParts) => new Date(Date.UTC(p.year, p.month - 1, p.day, 12))
const weekdayOf = (p: DateParts) => utc(p).getUTCDay()
const intl = (p: DateParts, lang: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, { ...options, timeZone: 'UTC' }).format(utc(p))

export function weekdayName(p: DateParts, lang: string): string {
  if (isTajik(lang)) return TG_WEEKDAYS[weekdayOf(p)] ?? ''
  const name = intl(p, lang, { weekday: 'long' })
  return name.charAt(0).toLocaleUpperCase(lang) + name.slice(1)
}

/** Day, month and year. In Tajik the month takes the izofat ending: "24 декабри 2026". */
export function longDate(p: DateParts, lang: string): string {
  if (isTajik(lang)) return `${p.day} ${(TG_MONTHS[p.month - 1] ?? '').toLocaleLowerCase('tg')}и ${p.year}`
  return intl(p, lang, { day: 'numeric', month: 'long', year: 'numeric' })
}

/** Compact axis label: short weekday and day of month. */
export function shortDay(p: DateParts, lang: string): string {
  if (isTajik(lang)) return `${TG_WEEKDAYS_SHORT[weekdayOf(p)] ?? ''} ${p.day}`
  return intl(p, lang, { weekday: 'short', day: 'numeric' })
}

export function shortMonth(p: DateParts, lang: string): string {
  if (isTajik(lang)) return (TG_MONTHS[p.month - 1] ?? '').slice(0, 3)
  return intl(p, lang, { month: 'short' })
}
