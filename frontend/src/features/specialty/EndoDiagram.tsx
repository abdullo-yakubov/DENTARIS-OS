import { useTranslation } from 'react-i18next'

/** Stroke of a canal by status: colour is always paired with a line pattern and a text label. */
const STYLE: Record<string, { className: string; width: number; dash?: string }> = {
  located: { className: 'stroke-muted', width: 2, dash: '2 5' },
  negotiated: { className: 'stroke-accent', width: 2, dash: '7 4' },
  shaped: { className: 'stroke-accent', width: 3 },
  obturated: { className: 'stroke-brand', width: 6 },
  not_negotiable: { className: 'stroke-danger', width: 3, dash: '3 3' },
}

/** Schematic of the canals of one tooth, one path per canal. Not to anatomical scale. */
export function EndoDiagram({ tooth, canals }: { tooth: number; canals: { name: string; workingLength: string; status: string }[] }) {
  const { t } = useTranslation()
  const upper = [1, 2, 5, 6].includes(Math.floor(tooth / 10))
  const count = canals.length
  const spread = Math.min(150, 45 * Math.max(count - 1, 0))
  const summary = canals.map((c) => `${c.name}: ${t(`specialty.endo.statuses.${c.status}`)}`).join(', ')
  // Drawn with roots down; upper teeth are mirrored so that roots point up.
  const flip = upper ? 'matrix(1 0 0 -1 0 230)' : undefined
  const y = (value: number) => (upper ? 230 - value : value)

  return (
    <figure>
      <svg viewBox="0 0 220 230" role="img" className="mx-auto w-full max-w-60" aria-label={`${t('specialty.endo.diagram', { tooth })}. ${summary}`}>
        <g transform={flip}>
          <path d="M45,30 Q75,12 110,26 Q145,12 175,30 L172,88 Q190,150 165,200 Q150,215 138,185 L122,125 Q110,108 98,125 L82,185 Q70,215 55,200 Q30,150 48,88 Z"
            className="fill-surface-2 stroke-line" strokeWidth="2" />
          <path d="M75,55 Q110,42 145,55 L135,95 L85,95 Z" className="fill-surface stroke-line" />
          {canals.map((c, i) => {
            const offset = count === 1 ? 0 : -spread / 2 + (spread / (count - 1)) * i
            const style = STYLE[c.status] ?? STYLE.located!
            return (
              <g key={i}>
                <path pathLength={1} d={`M${110 + offset * 0.3},92 Q${110 + offset * 0.75},130 ${110 + offset * 0.8},188`}
                  fill="none" strokeWidth={style.width} strokeLinecap="round" strokeDasharray={style.dash}
                  className={style.dash ? style.className : `${style.className} specialty-draw`} />
                {c.status === 'not_negotiable' && (
                  <path d={`M${104 + offset * 0.8},182 l12,12 m0,-12 l-12,12`} className="stroke-danger" strokeWidth="2" />
                )}
              </g>
            )
          })}
        </g>
        {canals.map((c, i) => {
          const offset = count === 1 ? 0 : -spread / 2 + (spread / (count - 1)) * i
          return (
            <text key={i} x={110 + offset * 0.95} y={y(i % 2 ? 224 : 210) + 3} textAnchor="middle" fontSize="11" className="fill-fg">
              {c.name}{c.workingLength && ` ${c.workingLength}`}
            </text>
          )
        })}
      </svg>
      <figcaption className="text-center text-xs text-muted">{t('specialty.endo.legend')}</figcaption>
    </figure>
  )
}
