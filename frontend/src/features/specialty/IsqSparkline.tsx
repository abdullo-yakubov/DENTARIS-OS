import { useTranslation } from 'react-i18next'
import { dayText } from './common'

const WIDTH = 320
const HEIGHT = 90

/** Implant stability readings in order. Values only; no threshold is drawn or implied. */
export function IsqSparkline({ readings }: { readings: { date: string; value: number }[] }) {
  const { t, i18n } = useTranslation()
  const values = readings.map((r) => r.value)
  const low = Math.min(...values) - 5
  const high = Math.max(...values) + 5
  const x = (i: number) => (readings.length === 1 ? WIDTH / 2 : 16 + (i * (WIDTH - 32)) / (readings.length - 1))
  const y = (v: number) => HEIGHT - 12 - ((v - low) / (high - low)) * (HEIGHT - 34)
  const summary = readings.map((r) => `${dayText(r.date, i18n.language)}: ${r.value}`).join('; ')
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full max-w-md" role="img" aria-label={`${t('specialty.implant.stability')}: ${summary}`}>
      {readings.length > 1 && (
        <path key={readings.length} pathLength={1} d={readings.map((r, i) => `${i ? 'L' : 'M'}${x(i)},${y(r.value)}`).join(' ')}
          fill="none" className="specialty-draw stroke-brand" strokeWidth="2.5" strokeLinejoin="round" />
      )}
      {readings.map((r, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(r.value)} r="4" className="fill-brand" />
          <text x={x(i)} y={y(r.value) - 9} textAnchor="middle" fontSize="11" fontWeight="700" className="fill-fg">{r.value}</text>
        </g>
      ))}
    </svg>
  )
}
