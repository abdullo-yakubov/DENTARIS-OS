import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Logo } from '@/components/brand/Logo'
import { MARK_PATH } from '@/components/brand/mark'
import { longDate, weekdayName } from '@/components/clock/format'
import { useMinuteNow } from '@/components/clock/useMinuteNow'
import { dateKeyOf, hhmm, zonedParts } from '@/components/clock/zone'
import { Monitor, Moon, Sun } from '@/components/icons'
import { LANGS } from '@/i18n'
import { useTheme } from '@/lib/theme'
import './auth.css'

const THEMES = [{ mode: 'light', Icon: Sun }, { mode: 'dark', Icon: Moon }, { mode: 'system', Icon: Monitor }] as const

/** The construction of the mark: its grid lines, its outline and the point it turns around. */
function MarkConstruction() {
  return (
    <svg className="auth-art" viewBox="0 0 64 64" aria-hidden focusable="false">
      <path className="auth-art-grid" d="M12-24V88M23-24V88M32-24V88M41-24V88M52-24V88M-24 9H88M-24 32H88M-24 55H88M-12-12 76 76" />
      <circle className="auth-art-grid" cx="32" cy="32" r="28.5" />
      <path className="auth-art-fill" d={MARK_PATH} />
      <path className="auth-art-line" d={MARK_PATH} pathLength={1} />
      <circle className="auth-art-point" cx="32" cy="32" r="0.7" />
    </svg>
  )
}

/** Local time of this device: there is no signed-in clinic yet, so no clinic time zone. */
function LocalTime() {
  const { i18n } = useTranslation()
  const parts = zonedParts(useMinuteNow())
  return (
    <p className="relative text-right lg:text-left">
      <time className="block text-3xl font-semibold leading-none tracking-tight tabular-nums lg:text-7xl" dateTime={`${dateKeyOf(parts)}T${hhmm(parts)}`}>{hhmm(parts)}</time>
      <span className="mt-1.5 block text-xs text-muted lg:mt-3 lg:text-lg">{weekdayName(parts, i18n.language)}, {longDate(parts, i18n.language)}</span>
    </p>
  )
}

const chip = 'grid h-11 min-w-11 place-items-center rounded-lg px-2 text-sm font-medium transition-colors'
const chipState = (on: boolean) => (on ? 'bg-surface text-brand shadow-sm' : 'text-muted hover:text-fg')

function Preferences() {
  const { t, i18n } = useTranslation()
  const { mode, setMode } = useTheme()
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <div role="group" aria-label={t('common.language')} className="flex rounded-xl bg-surface-2 p-0.5">
        {LANGS.map((l) => (
          <button key={l.code} type="button" lang={l.code} title={l.label} aria-label={l.label} aria-pressed={i18n.language === l.code}
            className={`${chip} ${chipState(i18n.language === l.code)}`} onClick={() => void i18n.changeLanguage(l.code)}>
            {l.code.toUpperCase()}
          </button>
        ))}
      </div>
      <div role="group" aria-label={t('common.theme')} className="flex rounded-xl bg-surface-2 p-0.5">
        {THEMES.map(({ mode: m, Icon }) => (
          <button key={m} type="button" title={t(`common.${m}`)} aria-label={t(`common.${m}`)} aria-pressed={mode === m}
            className={`${chip} ${chipState(mode === m)}`} onClick={() => setMode(m)}>
            <Icon size={18} />
          </button>
        ))}
      </div>
    </div>
  )
}

/** Shared frame of the sign-in and first-setup screens. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-full flex-col lg:grid lg:grid-cols-[1.1fr_1fr]">
      {/* Always dark, in both themes: the `dark` class redeclares the colour tokens inside it. */}
      <div className="auth-panel dark relative isolate flex items-center justify-between gap-4 overflow-hidden p-5 text-fg lg:flex-col lg:items-start lg:p-12">
        <MarkConstruction />
        <Logo size={48} animated className="relative text-lg lg:text-xl" />
        <div className="lg:space-y-6">
          <LocalTime />
          <p className="relative hidden max-w-xs border-t border-line pt-5 text-base text-muted lg:block">{t('app.tagline')}</p>
        </div>
      </div>
      <main className="flex flex-1 flex-col p-4 lg:p-8">
        <Preferences />
        <div className="animate-fade-in m-auto w-full max-w-sm py-8">
          <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </main>
    </div>
  )
}
