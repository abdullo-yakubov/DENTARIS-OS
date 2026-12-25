// View from the biting side in a 40 x 40 box. Outlines are stored with buccal at the top and mesial towards +x.
import { isLeft, isPosterior, isUpper, toothClass, type SurfaceId } from '../teeth3d/anatomy'
import { zoneLayout, type ZoneLayout } from './orientation'

export interface OcclusalShape {
  outline: string
  /** Cusp ridges and fissures. */
  detail: string
}

const upperMolar: OcclusalShape = {
  outline: 'M8 5C13 1.5 18 4.5 21 3.5C27 1.5 35 3 36.5 9C38.5 15 36 19 37 25C38.5 33 33 38 26 37C21 36 18 38.5 12 36.5C4 34 2.5 29 4 23C5.5 18 2.5 8.5 8 5Z',
  detail: 'M20 8C19 13 22 17 20 20C17 24 13 23 10 26M20 20C24 21 27 25 27 31M20 20L31 17M20 20L9 15M9 9Q13 12 16 9M25 9Q28 12 32 9M10 32Q14 29 17 32',
}
const lowerMolar: OcclusalShape = {
  outline: 'M9 5C15 2 25 2 31 5C37 8 37.5 14 36.5 20C38 27 36 33 30 35.5C24 38 15 38 10 35.5C4 33 2.5 27 3.5 20C2.5 13 4 7.5 9 5Z',
  detail: 'M7 20C12 19 16 21 20 20S28 19 33 20M14 5.5C14 11 15 16 16 20M26 5.5C26 11 25 16 24 20M20 20C20 25 20 31 21 36M9 12Q11 14 14 12M26 12Q29 14 31 12M10 28Q13 26 16 28M25 28Q28 26 31 28',
}
const premolar: OcclusalShape = {
  outline: 'M20 3C30 3 34 9 33.5 17C33 24 32 36.5 20 37C8 36.5 7 24 6.5 17C6 9 10 3 20 3Z',
  detail: 'M11 20Q20 23.5 29 20M11 20L9 16.5M11 20L9.5 24M29 20L31 16.5M29 20L30.5 24M15 9Q20 16 25 9M15 31Q20 25 25 31',
}
const canine: OcclusalShape = {
  outline: 'M20 6C27 8 34 13 36 19C34 25 28 33 20 35C12 33 6 25 4 19C6 13 13 8 20 6Z',
  detail: 'M6 19L20 17L34 19M20 8L20 17M20 23Q19 28 20 33',
}
const incisor: OcclusalShape = {
  outline: 'M4 15C9 10 31 10 36 15C37 19 36 22 33 25C29 32 25 34 20 34S11 32 7 25C4 22 3 19 4 15Z',
  detail: 'M6 18H34M9 24Q11 30 20 30.5M31 24Q29 30 20 30.5',
}

export function occlusalShape(fdi: number): OcclusalShape {
  switch (toothClass(fdi)) {
    case 'centralIncisor':
    case 'lateralIncisor': return incisor
    case 'canine': return canine
    case 'premolar1':
    case 'premolar2': return premolar
    default: return isUpper(fdi) ? upperMolar : lowerMolar
  }
}

/** Mirroring that turns a stored outline into the quadrant of the tooth. */
export function occlusalTransform(fdi: number): string {
  const x = isLeft(fdi) ? -1 : 1, y = isUpper(fdi) ? 1 : -1
  return `translate(20 20) scale(${x} ${y}) translate(-20 -20)`
}

export interface Zone { side: keyof ZoneLayout; surface: SurfaceId; d: string; x: number; y: number }

/** Five clickable areas in screen coordinates; they are clipped by the outline. Front teeth have a narrow incisal edge. */
export function zonesOf(fdi: number): Zone[] {
  const layout = zoneLayout(fdi)
  const [x0, y0, x1, y1] = isPosterior(fdi) ? [12, 12, 28, 28] : [9, 16.5, 31, 23.5]
  const areas: Record<keyof ZoneLayout, [string, number, number]> = {
    top: [`M0 0H40L${x1} ${y0}H${x0}Z`, 20, (y0 + 2) / 2],
    right: [`M40 0V40L${x1} ${y1}V${y0}Z`, (x1 + 37) / 2, 20],
    bottom: [`M40 40H0L${x0} ${y1}H${x1}Z`, 20, (y1 + 38) / 2],
    left: [`M0 40V0L${x0} ${y0}V${y1}Z`, (x0 + 3) / 2, 20],
    center: [`M${x0} ${y0}H${x1}V${y1}H${x0}Z`, 20, 20],
  }
  return (['top', 'right', 'bottom', 'left', 'center'] as const).map((side) => {
    const [d, x, y] = areas[side]
    return { side, surface: layout[side], d, x, y }
  })
}

/** Letter shown on the diagram. I and P are accepted by the server as synonyms of O and L. */
export function surfaceLetter(fdi: number, surface: SurfaceId): string {
  if (surface === 'O' && !isPosterior(fdi)) return 'I'
  if (surface === 'L' && isUpper(fdi)) return 'P'
  return surface
}
