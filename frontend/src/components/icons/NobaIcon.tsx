import type { ComponentPropsWithRef, JSX, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import './icons.css'

export type NobaIconProps = ComponentPropsWithRef<'svg'> & {
  size?: number | string
  strokeWidth?: number | string
  /** Loop the icon's motion instead of playing it once on hover / focus. */
  animate?: boolean
  /** Accessible name. Without it the icon is decorative (aria-hidden). */
  title?: string
}

export type NobaIcon = ((props: NobaIconProps) => JSX.Element) & { displayName?: string }
export type LucideIcon = NobaIcon

export function createIcon(name: string, body: ReactNode): NobaIcon {
  const Component: NobaIcon = ({ size = 24, strokeWidth, animate, title, className, children, ...rest }) => {
    const named = Boolean(title || rest['aria-label'] || rest['aria-labelledby'])
    // Optical sizing: at list and button sizes the line is a little heavier so that it does not fade.
    const weight = strokeWidth ?? (typeof size === 'number' && size <= 18 ? 1.9 : 1.75)
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
        role={named ? 'img' : undefined}
        aria-hidden={named ? undefined : true}
        className={cn('nb-icon', animate && 'nb-live', className)}
        {...rest}
      >
        {title ? <title>{title}</title> : null}
        {body}
        {children}
      </svg>
    )
  }
  Component.displayName = name
  return Component
}
