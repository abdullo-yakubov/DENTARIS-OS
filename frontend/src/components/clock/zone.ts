/** Pure time helpers: wall-clock parts in a time zone and the geometry of an analogue dial. */
export interface ZonedParts {
  year: number; month: number; day: number
  /** 0 = Sunday. */
  weekday: number
  hour: number; minute: number; second: number
}

/** The given zone if the runtime knows it, otherwise undefined (= the device zone). */
export function resolveTimeZone(id: string | null | undefined): string | undefined {
  if (!id) return undefined
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: id })
    return id
  } catch {
    return undefined
  }
}

/** City names for the zones of the region; Intl has no reliable Tajik data. */
const CITIES: Record<string, { ru: string; tg: string }> = {
  'Asia/Dushanbe': { ru: 'Душанбе', tg: 'Душанбе' }, 'Asia/Tashkent': { ru: 'Ташкент', tg: 'Тошканд' },
  'Asia/Samarkand': { ru: 'Самарканд', tg: 'Самарқанд' }, 'Asia/Bishkek': { ru: 'Бишкек', tg: 'Бишкек' },
  'Asia/Almaty': { ru: 'Алматы', tg: 'Алмаато' }, 'Asia/Ashgabat': { ru: 'Ашхабад', tg: 'Ашқобод' },
}

/** A readable zone name with its UTC offset, e.g. "Душанбе (UTC+5)". Falls back to the city of the zone id. */
export function zoneLabel(timeZone: string, lang: string, at: number = Date.now()): string {
  const known = CITIES[timeZone]
  const city = (lang.startsWith('ru') ? known?.ru : lang.startsWith('tg') ? known?.tg : undefined)
    ?? timeZone.slice(timeZone.lastIndexOf('/') + 1).replaceAll('_', ' ')
  try {
    const offset = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(at).find((p) => p.type === 'timeZoneName')?.value.replace('GMT', 'UTC')
    return offset ? `${city} (${offset})` : city
  } catch {
    return city
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(timeZone: string | undefined) {
  const key = timeZone ?? ''
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      ...(timeZone ? { timeZone } : {}), hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    })
    formatters.set(key, f)
  }
  return f
}

export function zonedParts(instant: number | string | Date, timeZone?: string): ZonedParts {
  const found: Record<string, number> = {}
  for (const p of formatter(timeZone).formatToParts(new Date(instant))) if (p.type !== 'literal') found[p.type] = Number(p.value)
  const year = found.year ?? 1970
  const month = found.month ?? 1
  const day = found.day ?? 1
  return { year, month, day, weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(), hour: (found.hour ?? 0) % 24, minute: found.minute ?? 0, second: found.second ?? 0 }
}

const pad = (n: number) => String(n).padStart(2, '0')
export const hhmm = (p: { hour: number; minute: number }) => `${pad(p.hour)}:${pad(p.minute)}`
export const dateKeyOf = (p: { year: number; month: number; day: number }) => `${p.year}-${pad(p.month)}-${pad(p.day)}`
export const dateKey = (instant: number | string | Date, timeZone?: string) => dateKeyOf(zonedParts(instant, timeZone))
export const timeIn = (instant: number | string | Date, timeZone?: string) => hhmm(zonedParts(instant, timeZone))

/** Calendar arithmetic on `YYYY-MM-DD`, independent of any time zone. */
export function addDays(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Hand angles in degrees, clockwise from 12 o'clock. */
export function handAngles(p: { hour: number; minute: number; second: number }) {
  return {
    hour: (p.hour % 12) * 30 + p.minute * 0.5,
    minute: p.minute * 6 + p.second * 0.1,
    second: p.second * 6,
  }
}

/** Minutes after midnight for `HH:mm` or `HH:mm:ss`; null when malformed. */
export function parseHm(value: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(value ?? '')
  if (!m) return null
  const minutes = Number(m[1]) * 60 + Number(m[2])
  return Number(m[2]) < 60 && minutes <= 24 * 60 ? minutes : null
}

/** The working day on a 12-hour dial: start angle and clockwise sweep, capped at a full circle. */
export function workdayArc(start: string | null | undefined, end: string | null | undefined): { from: number; sweep: number } | null {
  const a = parseHm(start)
  const b = parseHm(end)
  if (a === null || b === null || b <= a) return null
  return { from: (a % 720) / 2, sweep: Math.min((b - a) / 2, 360) }
}

export function polar(cx: number, cy: number, r: number, degrees: number) {
  const rad = ((degrees - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

/** SVG path of a clockwise arc. A full circle is drawn as two halves. */
export function arcPath(cx: number, cy: number, r: number, from: number, sweep: number): string {
  const at = (deg: number) => { const p = polar(cx, cy, r, deg); return `${p.x.toFixed(2)} ${p.y.toFixed(2)}` }
  if (sweep >= 360) return `M ${at(from)} A ${r} ${r} 0 1 1 ${at(from + 180)} A ${r} ${r} 0 1 1 ${at(from)}`
  return `M ${at(from)} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(from + sweep)}`
}
