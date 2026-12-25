/** Clinic-time-zone arithmetic on top of Intl. A "date key" is YYYY-MM-DD, "minutes" are wall-clock minutes from that date's midnight. */

import { longDate, shortDay, shortMonth, weekdayName } from '@/components/clock/format'
import { intlLocale } from '@/lib/format'

const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(timeZone: string) {
  let f = formatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    formatters.set(timeZone, f)
  }
  return f
}

/** False for ids the browser does not know (the caller then falls back and says so). */
export function isKnownZone(timeZone: string) {
  try { formatter(timeZone); return true } catch { return false }
}

const pad = (n: number) => String(n).padStart(2, '0')

function wallClock(instant: number, timeZone: string) {
  const p: Record<string, number> = {}
  for (const part of formatter(timeZone).formatToParts(instant)) if (part.type !== 'literal') p[part.type] = Number(part.value)
  return { year: p.year!, month: p.month!, day: p.day!, hour: p.hour!, minute: p.minute!, second: p.second! }
}

function offsetMs(instant: number, timeZone: string) {
  const w = wallClock(instant, timeZone)
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - Math.floor(instant / 1000) * 1000
}

export function zonedParts(iso: string | number | Date, timeZone: string) {
  const w = wallClock(new Date(iso).getTime(), timeZone)
  return { date: `${w.year}-${pad(w.month)}-${pad(w.day)}`, minutes: w.hour * 60 + w.minute }
}

const dayParts = (date: string) => {
  const [year, month, day] = date.split('-').map(Number)
  return { year: year!, month: month!, day: day! }
}

const keyToUtc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y!, m! - 1, d!)
}

/** Wall-clock time in the zone -> ISO UTC instant. Minutes may exceed one day. */
export function zonedToUtc(date: string, minutes: number, timeZone: string) {
  const guess = keyToUtc(date) + minutes * 60_000
  const first = guess - offsetMs(guess, timeZone)
  const second = guess - offsetMs(first, timeZone)
  return new Date(second).toISOString()
}

export const addDays = (date: string, days: number) => new Date(keyToUtc(date) + days * 86_400_000).toISOString().slice(0, 10)
export const diffDays = (date: string, from: string) => Math.round((keyToUtc(date) - keyToUtc(from)) / 86_400_000)
export const todayKey = (timeZone: string, now: number = Date.now()) => zonedParts(now, timeZone).date

/** Minutes of an instant counted from midnight of `date` in the zone (negative or above 1440 for other days). */
export function minutesFrom(date: string, iso: string, timeZone: string) {
  const p = zonedParts(iso, timeZone)
  return diffDays(p.date, date) * 1440 + p.minutes
}

export const toHHMM = (minutes: number) => {
  const m = ((minutes % 1440) + 1440) % 1440
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
}
export const parseHHMM = (value: string) => {
  const [h, m] = value.split(':').map(Number)
  return h! * 60 + m!
}

/** tg has no reliable Intl data: its names come from the project's calendar dictionary. */
export const formatTime = (iso: string, timeZone: string, locale: string) =>
  new Date(iso).toLocaleTimeString(intlLocale(locale), { timeZone, hour: '2-digit', minute: '2-digit' })

export function formatDateTime(iso: string, timeZone: string, locale: string) {
  if (!locale.startsWith('tg'))
    return new Date(iso).toLocaleString(intlLocale(locale), { timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const p = dayParts(zonedParts(iso, timeZone).date)
  return `${shortDay(p, 'tg')} ${shortMonth(p, 'tg').toLocaleLowerCase('tg')}, ${formatTime(iso, timeZone, locale)}`
}

export function formatDateKey(date: string, locale: string) {
  if (locale.startsWith('tg')) return `${weekdayName(dayParts(date), 'tg')}, ${longDate(dayParts(date), 'tg')}`
  return new Date(keyToUtc(date)).toLocaleDateString(intlLocale(locale), { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

export const durationMinutes = (startsAt: string, endsAt: string) => Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / 60_000)
