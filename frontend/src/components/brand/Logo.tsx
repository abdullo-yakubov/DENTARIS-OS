import { useId } from 'react'
import { BRAND } from '@/lib/brand'
import { cn } from '@/lib/utils'
import { DIAGONAL_PATH, MARK_PATH } from './mark'
import './logo.css'

type MarkProps = {
  size?: number
  /** Puts the mark on the navy app tile; without it the mark sits directly on the surface. */
  tile?: boolean
  /** One flat colour (currentColor), no tile: print, stamps, watermarks. */
  mono?: boolean
  /** One-time entrance. Meant for the sign-in screen only. */
  animated?: boolean
  className?: string
}

/** The mark without the wordmark. Decorative: give the surrounding element its accessible name. */
export function LogoMark({ size = 32, tile = true, mono = false, animated = false, className }: MarkProps) {
  const id = useId()
  const url = (k: string) => `url(#${id}${k})`
  const onTile = tile && !mono
  return (
    <svg width={size} height={size} viewBox={onTile ? '0 0 64 64' : '8 8 48 48'} aria-hidden focusable="false" className={cn('shrink-0', animated && 'logo-animated', className)}>
      {!mono && (
        <defs>
          <linearGradient id={`${id}t`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#17456b" /><stop offset="1" stopColor="#0a1d36" /></linearGradient>
          <linearGradient id={`${id}m`} gradientUnits="userSpaceOnUse" x1="12" y1="8" x2="46" y2="58"><stop stopColor="#a5f5e6" /><stop offset="1" stopColor="#1fb5a6" /></linearGradient>
          <linearGradient id={`${id}d`} gradientUnits="userSpaceOnUse" x1="22" y1="14" x2="42" y2="50">
            <stop stopColor="#075e6b" stopOpacity=".55" /><stop offset=".5" stopColor="#075e6b" stopOpacity="0" /><stop offset="1" stopColor="#075e6b" stopOpacity=".55" />
          </linearGradient>
        </defs>
      )}
      {onTile && <rect className="logo-tile" width="64" height="64" rx="16" fill={url('t')} />}
      <path className="logo-shape" d={MARK_PATH} fill={mono ? 'currentColor' : url('m')} />
      {!mono && <path className="logo-fold" d={DIAGONAL_PATH} fill={url('d')} />}
      {animated && <path className="logo-line" d={MARK_PATH} pathLength={1} fill="none" stroke={mono ? 'currentColor' : '#a5f5e6'} strokeWidth="1.2" strokeLinejoin="round" />}
    </svg>
  )
}

export function Logo({ className, size = 32, animated }: { className?: string; size?: number; animated?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark size={size} animated={animated ?? false} />
      <span className="flex flex-col leading-none">
        <span className="text-[1.05em] font-bold tracking-[0.16em]">{BRAND.name}</span>
        <span className="mt-1 text-[0.62em] font-medium tracking-[0.06em] opacity-75">{BRAND.suffix}</span>
      </span>
    </span>
  )
}
