// FDI numbering, tooth surfaces and everything that is measured on the model.
import type { Layer, ToothModel, Vec3 } from './asset'
import { chooseCut, contour, cutField, nearest, type Cut, type CutAxis } from './section'

export type SurfaceId = 'M' | 'O' | 'D' | 'B' | 'L'
export const SURFACES: readonly SurfaceId[] = ['M', 'O', 'D', 'B', 'L']
export type ToothClass = 'centralIncisor' | 'lateralIncisor' | 'canine' | 'premolar1' | 'premolar2' | 'molar1' | 'molar2' | 'molar3'

const quadrant = (fdi: number) => Math.floor(fdi / 10)
export const isUpper = (fdi: number) => [1, 2, 5, 6].includes(quadrant(fdi))
/** Left as the patient sees it: these teeth are drawn as mirrored copies of the right ones. */
export const isLeft = (fdi: number) => [2, 3, 6, 7].includes(quadrant(fdi))
export const isPrimary = (fdi: number) => fdi > 50
/** Number of the stored model: the same tooth of the patient's right side. */
export const modelOf = (fdi: number) => ({ 2: 10, 3: 40, 6: 50, 7: 80 })[quadrant(fdi)] ?? quadrant(fdi) * 10
export const rightTwin = (fdi: number) => modelOf(fdi) + (fdi % 10)

export function toothClass(fdi: number): ToothClass {
  const n = fdi % 10
  if (n === 1) return 'centralIncisor'
  if (n === 2) return 'lateralIncisor'
  if (n === 3) return 'canine'
  if (isPrimary(fdi)) return n === 4 ? 'molar1' : 'molar2'
  return (['premolar1', 'premolar2', 'molar1', 'molar2', 'molar3'] as const)[n - 4]!
}
export const isPosterior = (fdi: number) => fdi % 10 >= 4

/** Accepts the letters of the chart, including the synonyms the server allows: I = O, F = B, P = L. */
export function parseSurfaces(text: string | null | undefined): SurfaceId[] {
  const letters = (text ?? '').toUpperCase().replace(/I/g, 'O').replace(/F/g, 'B').replace(/P/g, 'L')
  return SURFACES.filter((s) => letters.includes(s))
}

/**
 * Place of a point on the crown, the same for the shader that paints a surface and for the pointer that picks it:
 * x towards the midline, height from the neck to the biting edge, z towards the lips or cheek, all about -1..1.
 */
export function place(model: ToothModel, x: number, y: number, z: number): Vec3 {
  const [x0, x1, z0, z1] = model.box
  return [((x - (x0 + x1) / 2) * 2 * model.mesial) / (x1 - x0), y / model.crown, ((z - (z0 + z1) / 2) * 2) / (z1 - z0)]
}
/** Must stay in step with `surfaceAt` in materials.ts. */
export function surfaceAt([x, y, z]: Vec3, posterior: boolean): SurfaceId {
  if (posterior ? y > 0.45 && Math.hypot(x, z) < 0.72 + 0.35 * Math.max(0, y - 0.8) : y > 0.88) return 'O'
  return Math.abs(x) > Math.abs(z) ? (x > 0 ? 'M' : 'D') : z > 0 ? 'B' : 'L'
}
export interface Span { from: Vec3; to: Vec3; mm: number }
export interface Measures {
  crown: number; root: number; width: number; depth: number
  volume: Record<Layer, number>; total: number; share: Record<Layer, number>
  roots: number; canals: number
}
/** Distances seen on one particular cut. */
export interface CutMeasures { cusp: Span; wall: Span; dentin: Span; toPulp: Span; contours: Record<'outer' | 'dentin' | 'pulp', Float32Array> }

export function measure(model: ToothModel): Measures {
  const { volume } = model, total = volume.enamel + volume.dentin + volume.cementum + volume.pulp, [x0, x1, z0, z1] = model.box
  const share = { enamel: volume.enamel / total, dentin: volume.dentin / total, cementum: volume.cementum / total, pulp: volume.pulp / total }
  const roots = new Set(model.canals.map((c) => c.name.replace(/\d/g, '').replace(/^M[BL]$/, isUpper(model.fdi) ? 'MB' : 'M'))).size
  return { crown: model.crown, root: model.root, width: x1 - x0, depth: z1 - z0, volume, total, share, roots, canals: model.canals.length }
}

const cuts = new WeakMap<ToothModel, Partial<Record<CutAxis, Cut>>>()
export function cutOf(model: ToothModel, axis: CutAxis): Cut {
  const known = cuts.get(model) ?? {}
  cuts.set(model, known)
  return (known[axis] ??= chooseCut(model, axis))
}
/** Atlases show front teeth and premolars from the side, molars along the arch. */
export const naturalAxis = (fdi: number): CutAxis => (fdi % 10 >= 6 || (isPrimary(fdi) && fdi % 10 >= 4) ? 'along' : 'across')

export function measureCut(model: ToothModel, cut: Cut, shift: number): CutMeasures {
  const count = model.outer.length / 3, line = (surface: Float32Array) => { const f = new Float32Array(count); cutField(surface, 3, cut, shift, f); return contour(surface, model.index, f) }
  const outer = line(model.outer), dentin = line(model.dentin), pulp = line(model.pulp), across = cut.normal === 2 ? 0 : 2
  const span = (from: Vec3, to: Float32Array): Span => { const n = nearest(to, from); return { from, to: n.point, mm: n.distance } }
  const pick = (score: (p: Vec3) => number, from = outer): Vec3 => {
    let best = -Infinity, point: Vec3 = [0, 0, 0]
    for (let i = 0; i < from.length; i += 3) { const p: Vec3 = [from[i]!, from[i + 1]!, from[i + 2]!], s = score(p); if (s > best) { best = s; point = p } }
    return point
  }
  const tip = pick((p) => p[1]), wallPoint = pick((p) => (Math.abs(p[1] - model.crown * 0.52) < 0.4 ? Math.abs(p[across]) * (Math.sign(p[across]) === Math.sign(tip[across]) ? 0.9 : 1) : -Infinity))
  const wall = span(wallPoint, dentin), cusp = span(tip, dentin)
  return { cusp, wall, dentin: span(wall.to, pulp), toPulp: span(tip, pulp), contours: { outer, dentin, pulp } }
}
