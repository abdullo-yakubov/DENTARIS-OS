import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'
import { Maximize2, Minimize2, Moon, Sun, Volume2, VolumeOff } from '@/components/icons'
import { Button, ErrorState, Skeleton } from '@/components/ui/primitives'
import { isLanguage } from '@/i18n'
import { ApiError, get } from '@/lib/api'
import { intlLocale } from '@/lib/format'
import { useTheme } from '@/lib/theme'
import { useNow } from '../schedule/queries'
import { formatTime } from '../schedule/time'
import type { PublicBoard } from './types'
import { useCallAnnouncer } from './useCallAnnouncer'
import './board.css'

// The public limit is 60 requests a minute per address: two screens at this pace use 24.
const POLL_MS = 5_000
const BACKOFF_MS = 20_000

const gone = (e: unknown) => e instanceof ApiError && e.status === 404

/** Keeps the TV awake where the browser supports it; the lock is lost when the tab is hidden and taken again after. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let active = true
    const request = async () => {
      if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (active) lock = next
        else void next.release()
      } catch { /* refused (battery saver): the screen follows the device settings */ }
    }
    const onVisible = () => void request()
    void request()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release()
    }
  }, [])
}

function useFullscreen() {
  const [full, setFull] = useState(() => !!document.fullscreenElement)
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  const toggle = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {})
  return { full, toggle }
}

export function PublicBoardPage() {
  const { token = '' } = useParams()
  const { t, i18n } = useTranslation()
  const q = useQuery({
    queryKey: ['public-board', token],
    queryFn: () => get<PublicBoard>(`/api/public/board/${encodeURIComponent(token)}`),
    retry: false,
    // no polling while the tab is hidden (react-query default); slower after a failure or a rate limit
    refetchInterval: (query) => (gone(query.state.error) ? false : query.state.status === 'error' ? BACKOFF_MS : POLL_MS),
    networkMode: 'always',
  })

  if (gone(q.error)) return <Centered><p className="text-2xl">{t('queue.board.unavailable')}</p></Centered>
  if (!q.data) {
    return (
      <Centered>
        {q.isError ? <ErrorState message={t('queue.board.offline')} onRetry={() => void q.refetch()} /> : <Skeleton className="h-64 w-full max-w-3xl" />}
      </Centered>
    )
  }
  const first = q.data.languages[0]
  return <Board board={q.data} offline={q.isError} receivedAt={q.dataUpdatedAt} language={isLanguage(first) ? first : i18n.language} />
}

const Centered = ({ children }: { children: ReactNode }) =>
  <main className="grid h-dvh place-items-center bg-surface-2 p-6 text-center text-fg">{children}</main>

function Board({ board, offline, receivedAt, language }: { board: PublicBoard; offline: boolean; receivedAt: number; language: string }) {
  const { i18n } = useTranslation()
  const t = i18n.getFixedT(language)
  const { resolved, setMode } = useTheme()
  const sound = useCallAnnouncer(board.tickets, board.languages, board.soundDefault)
  const fullscreen = useFullscreen()
  useWakeLock()

  const now = useNow(1_000) + (Date.parse(board.serverTime) - receivedAt)
  const clock = (value: string | number) => formatTime(new Date(value).toISOString(), board.timeZoneId, intlLocale(language))
  const called = board.tickets.filter((x) => x.state === 'Called').sort((a, b) => (b.calledAt ?? '').localeCompare(a.calledAt ?? ''))
  const inService = board.tickets.filter((x) => x.state === 'InService')
  const waiting = board.tickets.filter((x) => x.state === 'Waiting')

  return (
    <main className="flex h-dvh flex-col gap-4 overflow-y-auto bg-surface-2 p-4 text-fg sm:p-8" lang={language}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[clamp(1.5rem,3vw,3rem)] font-bold leading-tight">{board.title || t('queue.board.heading')}</h1>
          <p className="text-[clamp(1rem,1.6vw,1.5rem)] text-muted">{board.clinicName}</p>
        </div>
        <time className="text-[clamp(2rem,4vw,4.5rem)] font-semibold tabular-nums">{clock(now)}</time>
      </header>

      <p role="status" className={offline ? 'rounded-card border border-warning px-4 py-2 text-lg text-warning' : 'sr-only'}>
        {offline ? t('queue.board.offlineSince', { time: clock(board.serverTime) }) : ''}
      </p>

      <div className="grid flex-1 content-start gap-6 lg:grid-cols-[3fr_2fr]">
        <section aria-label={t('queue.columns.Called')} aria-live="polite">
          <h2 className="mb-3 text-[clamp(1.25rem,2vw,2rem)] font-semibold">{t('queue.columns.Called')}</h2>
          {called.length === 0 ? <p className="rounded-card border border-dashed border-line p-8 text-xl text-muted">{t('queue.board.noneCalled')}</p> : (
            <ul className="grid gap-4">
              {called.map((x) => (
                <li key={`${x.code}|${x.calledAt}`} className="queue-called-in flex flex-wrap items-center justify-between gap-4 rounded-card border-2 border-brand bg-surface px-6 py-4 text-brand">
                  <span className="text-[clamp(4rem,10vw,11rem)] font-black leading-none tabular-nums">{x.code}</span>
                  {x.place && <span className="text-[clamp(1.5rem,3.5vw,4rem)] font-semibold text-fg">{x.place}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="grid content-start gap-6">
          {inService.length > 0 && (
            <section aria-label={t('queue.columns.InService')}>
              <h2 className="mb-3 text-[clamp(1.25rem,2vw,2rem)] font-semibold">{t('queue.columns.InService')}</h2>
              <ul className="grid gap-2">
                {inService.map((x) => (
                  <li key={x.code} className="flex items-baseline justify-between gap-3 rounded-card border border-line bg-surface px-4 py-2">
                    <span className="text-[clamp(1.75rem,3vw,3rem)] font-bold tabular-nums">{x.code}</span>
                    <span className="truncate text-[clamp(1rem,1.8vw,1.75rem)] text-muted">{x.place}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-label={t('queue.columns.Waiting')}>
            <h2 className="mb-3 text-[clamp(1.25rem,2vw,2rem)] font-semibold">{t('queue.columns.Waiting')}</h2>
            {waiting.length === 0 ? <p className="text-xl text-muted">{t('queue.board.noneWaiting')}</p> : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {waiting.map((x) => (
                  <li key={x.code} className="rounded-card border border-line bg-surface px-4 py-2">
                    <span className="block text-[clamp(1.75rem,3vw,3rem)] font-bold tabular-nums">{x.code}</span>
                    {x.estimatedWaitMinutes !== null && <span className="text-lg text-muted">{t('queue.board.about', { n: x.estimatedWaitMinutes })}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-end gap-3">
        {!sound.active ? (
          <Button type="button" variant={sound.wanted ? 'primary' : 'secondary'} className="min-h-11" onClick={sound.enable}>
            <Volume2 size={18} aria-hidden />{t('queue.sound.enable')}
          </Button>
        ) : (
          <>
            <label className="flex min-h-11 items-center gap-2 text-sm text-muted">
              {t('queue.sound.volume')}
              <input type="range" min={0} max={1} step={0.1} value={sound.volume} onChange={(e) => sound.setVolume(Number(e.target.value))} />
            </label>
            <Button type="button" variant="ghost" className="min-h-11" onClick={sound.test}>{t('queue.sound.test')}</Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={sound.disable}>
              <VolumeOff size={18} aria-hidden />{t('queue.sound.disable')}
            </Button>
          </>
        )}
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11" aria-label={t('queue.board.theme')}
          onClick={() => setMode(resolved === 'dark' ? 'light' : 'dark')}>
          {resolved === 'dark' ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
        </Button>
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11"
          aria-label={t(fullscreen.full ? 'queue.board.exitFullscreen' : 'queue.board.fullscreen')} onClick={fullscreen.toggle}>
          {fullscreen.full ? <Minimize2 size={18} aria-hidden /> : <Maximize2 size={18} aria-hidden />}
        </Button>
      </footer>
    </main>
  )
}
