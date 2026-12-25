// Loads the packed tooth models produced by tools/teeth3d/build.mjs and refines them for display.
// Geometry: BodyParts3D, © The Database Center for Life Science, CC BY 4.0, modified. See ATTRIBUTION.md.
import { stencil, subdivide, type Stencil } from './subdivide'
import assetUrl from './teeth.bin?url'

export type Vec3 = [number, number, number]
export type Layer = 'enamel' | 'dentin' | 'cementum' | 'pulp'
export type ArchId = 'upperPermanent' | 'lowerPermanent' | 'upperPrimary' | 'lowerPrimary'

/** Local frame of a tooth, mm: origin at the centre of the neck, +y to the biting edge, +z to the lips or cheek. */
export interface ToothModel {
  fdi: number
  /** The source has no such tooth: this one is warped from a similar permanent tooth. */
  derived: boolean
  index: Uint32Array
  /** Outer surface, dentin surface and pulp wall share vertex order, so a vertex is a column through the layers. */
  outer: Float32Array
  dentin: Float32Array
  pulp: Float32Array
  /** Per vertex: openness by itself, near its neighbours, near the gum; height above the neck line (+-2 mm). */
  shade: Float32Array
  origin: Vec3
  rotation: [number, number, number, number]
  /** Sign of local x that points to the midline. */
  mesial: number
  crown: number
  root: number
  box: [number, number, number, number]
  /** Largest rise of the neck line between the teeth, mm. */
  cervicalRise: number
  /** Volume of every layer, mm3. */
  volume: Record<Layer, number>
  /** Height of the pulp chamber floor, molars only. */
  floor: number | null
  /** Root canals from the chamber to the apex: x, y, z, radius. */
  canals: { name: string; path: [number, number, number, number][] }[]
  /** Tips of the pulp horns. */
  horns: Vec3[]
}
export interface GumModel { arch: ArchId; index: Uint32Array; position: Float32Array; shade: Float32Array; columns: number; ring: number }
export interface TeethAsset { teeth: Map<number, ToothModel>; gums: Map<ArchId, GumModel> }

interface PackedTooth extends Omit<ToothModel, 'index' | 'outer' | 'dentin' | 'pulp' | 'shade'> {
  source: number; vertices: number; faces: number; index: number; shade: number
  position: number; positionScale: number; dentin: number; dentinScale: number; pulp: number; pulpScale: number
}
interface PackedGum { arch: ArchId; columns: number; ring: number; position: number; positionScale: number; shade: number; swapped: boolean }

let pending: Promise<TeethAsset> | null = null

/** The asset is immutable, so one decoded copy serves every viewer. A failed load can be retried. */
export function loadTeeth(): Promise<TeethAsset> {
  pending ??= fetch(assetUrl)
    .then((r) => { if (!r.ok) throw new Error(`teeth asset: HTTP ${r.status}`); return r.arrayBuffer() })
    .then(decode)
    .catch((e: unknown) => { pending = null; throw e })
  return pending
}

export function decode(buffer: ArrayBuffer): TeethAsset {
  const view = new DataView(buffer)
  if (view.getUint32(0, false) !== 0x44543344) throw new Error('teeth asset: bad signature')
  const jsonLength = view.getUint32(4, true), base = 8 + jsonLength
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, jsonLength))) as { version: number; teeth: PackedTooth[]; gums: PackedGum[] }
  if (header.version !== 3) throw new Error(`teeth asset: unsupported version ${header.version}`)

  const points = (offset: number, count: number, scale: number) => Float32Array.from(new Int16Array(buffer, base + offset, count * 3), (x) => x * scale)
  const bytes = (offset: number, count: number) => Float32Array.from(new Uint8Array(buffer, base + offset, count), (x) => x / 255)

  const stencils = new Map<number, Stencil>(), teeth = new Map<number, ToothModel>(), gums = new Map<ArchId, GumModel>()
  for (const t of header.teeth) {
    let s = stencils.get(t.source)
    if (!s) stencils.set(t.source, (s = stencil(new Uint16Array(buffer, base + t.index, t.faces * 3), t.vertices)))
    teeth.set(t.fdi, {
      ...t, index: s.index,
      outer: subdivide(points(t.position, t.vertices, t.positionScale), 3, s),
      dentin: subdivide(points(t.dentin, t.vertices, t.dentinScale), 3, s),
      pulp: subdivide(points(t.pulp, t.vertices, t.pulpScale), 3, s),
      shade: subdivide(bytes(t.shade, t.vertices * 4), 4, s),
    })
  }
  for (const g of header.gums) {
    const n = g.columns * g.ring, index: number[] = []
    for (let i = 0; i + 1 < g.columns; i++) for (let k = 0; k < g.ring; k++) {
      const a = i * g.ring + k, b = i * g.ring + ((k + 1) % g.ring), c = a + g.ring, d = b + g.ring
      if (g.swapped) index.push(a, c, b, b, c, d); else index.push(a, b, c, b, d, c)
    }
    gums.set(g.arch, { arch: g.arch, columns: g.columns, ring: g.ring, index: Uint32Array.from(index), position: points(g.position, n, g.positionScale), shade: bytes(g.shade, n * 2) })
  }
  return { teeth, gums }
}
