// Pure layout logic of the 2D chart: rows, keyboard neighbours, surface orientation and the silhouette of each tooth.
import { isLeft, isPrimary, isUpper, toothClass, type SurfaceId } from '../teeth3d/anatomy'

export type Dentition = 'permanent' | 'primary'
export interface Rows { upper: number[]; lower: number[] }

/** FDI layout as displayed to the clinician: patient's right is on the viewer's left. */
export const ROWS: Record<Dentition, Rows> = {
  permanent: {
    upper: [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
    lower: [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
  },
  primary: {
    upper: [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
    lower: [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
  },
}

/** Tooth that an arrow, Home or End key leads to; undefined when the key does not move. */
export function neighbourTooth({ upper, lower }: Rows, from: number, key: string): number | undefined {
  const inUpper = upper.includes(from)
  const row = inUpper ? upper : lower
  const i = row.indexOf(from)
  if (i < 0) return undefined
  if (key === 'ArrowRight') return row[Math.min(i + 1, row.length - 1)]
  if (key === 'ArrowLeft') return row[Math.max(i - 1, 0)]
  if (key === 'ArrowDown') return inUpper ? lower[i] : undefined
  if (key === 'ArrowUp') return inUpper ? undefined : upper[i]
  if (key === 'Home') return row[0]
  if (key === 'End') return row[row.length - 1]
  return undefined
}

export interface ZoneLayout { top: SurfaceId; right: SurfaceId; bottom: SurfaceId; left: SurfaceId; center: SurfaceId }

/** Mesial faces the midline; buccal faces away from the bite (top in the upper jaw, bottom in the lower). */
export function zoneLayout(fdi: number): ZoneLayout {
  const upper = isUpper(fdi), left = isLeft(fdi)
  return { top: upper ? 'B' : 'L', bottom: upper ? 'L' : 'B', left: left ? 'M' : 'D', right: left ? 'D' : 'M', center: 'O' }
}

export type Template =
  | 'upperCentral' | 'upperLateral' | 'upperCanine' | 'upperPremolar1' | 'upperPremolar2' | 'upperMolar'
  | 'lowerCentral' | 'lowerLateral' | 'lowerCanine' | 'lowerPremolar' | 'lowerMolar'
  | 'primaryUpperMolar' | 'primaryLowerMolar'
export interface ToothShapeRef { template: Template; sx: number; sy: number }

/** Which silhouette a tooth is drawn with and how it is scaled. Mirroring is separate, see `isLeft`. */
export function shapeOf(fdi: number): ToothShapeRef {
  const upper = isUpper(fdi), primary = isPrimary(fdi), cls = toothClass(fdi)
  const sized = (template: Template, sx = 1, sy = 1): ToothShapeRef =>
    primary ? { template, sx: sx * 0.9, sy: sy * 0.82 } : { template, sx, sy }
  switch (cls) {
    case 'centralIncisor': return sized(upper ? 'upperCentral' : 'lowerCentral')
    case 'lateralIncisor': return sized(upper ? 'upperLateral' : 'lowerLateral')
    case 'canine': return sized(upper ? 'upperCanine' : 'lowerCanine')
    case 'premolar1': return sized(upper ? 'upperPremolar1' : 'lowerPremolar')
    case 'premolar2': return sized(upper ? 'upperPremolar2' : 'lowerPremolar', 0.95, 0.97)
    default: {
      const [sx, sy] = cls === 'molar1' ? [1, 1] : cls === 'molar2' ? [0.93, 0.95] : [0.85, 0.87]
      if (primary) return sized(upper ? 'primaryUpperMolar' : 'primaryLowerMolar', sx, sy)
      return sized(upper ? 'upperMolar' : 'lowerMolar', sx, sy)
    }
  }
}
