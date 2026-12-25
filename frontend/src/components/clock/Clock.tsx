import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { longDate, weekdayName } from './format'
import { SecondHand } from './SecondHand'
import { useMinuteNow } from './useMinuteNow'
import { arcPath, dateKeyOf, handAngles, hhmm, polar, resolveTimeZone, workdayArc, zoneLabel, zonedParts } from './zone'
import './clock.css'

const TICKS = Array.from({ length: 60 }, (_, i) => i)
const NUMERALS = [12, 3, 6, 9]

/** Analogue dial with digital time, weekday and date in the clinic's time zone. No live region: nothing is announced by itself. */
export function Clock({ timeZoneId, workdayStart, workdayEnd }: { timeZoneId?: string | null; workdayStart?: string | null; workdayEnd?: string | null }) {
  const { t, i18n } = useTranslation()
  const faceId = useId()
  const zone = resolveTimeZone(timeZoneId)
  const parts = zonedParts(useMinuteNow(), zone)
  const angles = handAngles({ ...parts, second: 0 })
  const arc = workdayArc(workdayStart, workdayEnd)

  // A compact strip on phones, so that the work of the day stays on the first screen.
  return (
    <div className="flex min-w-0 items-center gap-4 lg:flex-col lg:text-center">
      <svg viewBox="0 0 200 200" className="clock-dial h-20 w-20 shrink-0 lg:h-52 lg:w-52" aria-hidden focusable="false">
        <defs>
          <radialGradient id={faceId} cx="50%" cy="38%" r="65%">
            <stop offset="55%" className="clock-face-in" />
            <stop offset="100%" className="clock-face-out" />
          </radialGradient>
        </defs>
        <circle cx="100" cy="100" r="96" fill={`url(#${faceId})`} />
        <circle cx="100" cy="100" r="92" className="clock-bezel" />
        <circle cx="100" cy="100" r="96" className="clock-rim" />
        {arc && <path d={arcPath(100, 100, 89, arc.from, arc.sweep)} className="clock-workday" />}
        {TICKS.map((i) => (
          <line key={i} x1="100" y1="19" x2="100" y2={i % 5 === 0 ? 29 : 23} transform={`rotate(${i * 6} 100 100)`} className={i % 5 === 0 ? 'clock-tick-hour' : 'clock-tick'} />
        ))}
        {NUMERALS.map((n) => {
          const p = polar(100, 100, 59, n * 30)
          return <text key={n} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" className="clock-numeral">{n}</text>
        })}
        <line x1="100" y1="110" x2="100" y2="54" strokeWidth="6" className="clock-hand" transform={`rotate(${angles.hour} 100 100)`} />
        <line x1="100" y1="113" x2="100" y2="32" strokeWidth="3.5" className="clock-hand" transform={`rotate(${angles.minute} 100 100)`} />
        <circle cx="100" cy="100" r="6" className="clock-cap" />
        <SecondHand />
      </svg>
      <div className="min-w-0">
        <p className="text-3xl font-semibold tabular-nums tracking-tight lg:text-4xl">
          <time dateTime={`${dateKeyOf(parts)}T${hhmm(parts)}`}>{hhmm(parts)}</time>
        </p>
        <p className="font-medium lg:mt-1">{weekdayName(parts, i18n.language)}</p>
        <p className="text-sm text-muted"><time dateTime={dateKeyOf(parts)}>{longDate(parts, i18n.language)}</time></p>
        {arc && <p className="text-xs text-muted lg:mt-2">{t('home.workday', { from: workdayStart?.slice(0, 5), to: workdayEnd?.slice(0, 5) })}</p>}
        <p className="text-xs text-muted">{zone ? t('home.clinicZone', { zone: zoneLabel(zone, i18n.language) }) : t('home.deviceZone')}</p>
      </div>
    </div>
  )
}
