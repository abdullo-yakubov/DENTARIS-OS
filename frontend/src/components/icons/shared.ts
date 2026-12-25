import type { CSSProperties } from 'react'

/** Soft depth layer of the duotone style. */
export const soft = { className: 'nb-soft', fill: 'currentColor', fillOpacity: 0.16, stroke: 'none' } as const

/** Solid dot or small detail. */
export const solid = { fill: 'currentColor', stroke: 'none' } as const

/** Rotate / scale around a point of the 24x24 grid instead of the element's own box. */
export const pivot = (x: number, y: number): CSSProperties => ({ transformBox: 'view-box', transformOrigin: `${x}px ${y}px` })

export const delay = (seconds: number) => ({ '--nb-delay': `${seconds}s` }) as CSSProperties
