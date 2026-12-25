// Opens a layered tooth: splits its surfaces along a cut and fills the cut with the tissue between them.
// Pure geometry without three.js. The cut may be curved, so that it can follow a root canal down to the apex.
import type { ToothModel, Vec3 } from './asset'

/** The cut runs along the dental arch (mesial to distal) or across it (cheek to tongue). */
export type CutAxis = 'along' | 'across'

export interface Cut {
  axis: CutAxis
  /** Index of the coordinate the cut is normal to: z for `along`, x for `across`. */
  normal: 0 | 2
  /** The half that faces the viewer lies on this side of the cut. */
  side: 1 | -1
  /** Position of the cut without any shift at height y, and its slope. */
  at: (y: number) => number
  slope: (y: number) => number
  /** How far the cut can be shifted, mm. */
  range: [number, number]
}

/** Vertex layout of every surface: position, normal, shade (4), place on the crown (4). */
export const STRIDE = 14
export interface Surface { data: Float32Array; index: Uint32Array }

/** One surface cut in two. Both halves share the vertices: the original ones and then the crossing points. */
export interface Halves { source: Surface; data: Float32Array; base: number; used: number; front: Uint32Array; fronts: number; back: Uint32Array; backs: number }

/** Vertex layout of the cut face: position, normal, depth (0 outside, 1 dentin border, 2 pulp), height over the neck, column. */
export const FACE_STRIDE = 11
export interface Face { data: Float32Array; used: number }

export function halves(source: Surface): Halves {
  const vertices = source.data.length / STRIDE, faces = source.index.length / 3, data = new Float32Array((vertices + faces) * STRIDE)
  data.set(source.data)
  return { source, data, base: vertices, used: vertices, front: new Uint32Array(faces * 6), fronts: 0, back: new Uint32Array(faces * 6), backs: 0 }
}

/** Splits a surface where the field changes sign; the front half has positive values. */
export function split(h: Halves, field: Float32Array) {
  const { index } = h.source, { data, front, back } = h, limit = data.length / STRIDE - 2
  let used = h.base, f = 0, b = 0
  const crossing = (i: number, j: number) => {
    const k = field[i]! / (field[i]! - field[j]!), o = used * STRIDE, p = i * STRIDE, q = j * STRIDE
    for (let c = 0; c < STRIDE; c++) data[o + c] = data[p + c]! + (data[q + c]! - data[p + c]!) * k
    return used++
  }
  for (let t = 0; t < index.length; t += 3) {
    let i = index[t]!, j = index[t + 1]!, k = index[t + 2]!
    const a = field[i]! >= 0, d = field[j]! >= 0, e = field[k]! >= 0
    if (a === d && d === e) {
      if (a) { front[f++] = i; front[f++] = j; front[f++] = k } else { back[b++] = i; back[b++] = j; back[b++] = k }
      continue
    }
    if (used > limit) continue
    // rotate the triangle so that vertex i is alone on its side
    if (a === d) [i, j, k] = [k, i, j]; else if (a === e) [i, j, k] = [j, k, i]
    const ij = crossing(i, j), ik = crossing(i, k)
    if (field[i]! >= 0) {
      front[f++] = i; front[f++] = ij; front[f++] = ik
      back[b++] = ij; back[b++] = j; back[b++] = k; back[b++] = ij; back[b++] = k; back[b++] = ik
    } else {
      back[b++] = i; back[b++] = ij; back[b++] = ik
      front[f++] = ij; front[f++] = j; front[f++] = k; front[f++] = ij; front[f++] = k; front[f++] = ik
    }
  }
  h.used = used; h.fronts = f; h.backs = b
}

/** Vertex normals of an indexed mesh, weighted by area. */
export function normals(position: Float32Array, index: Uint32Array): Float32Array {
  const out = new Float32Array(position.length)
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3, b = index[t + 1]! * 3, c = index[t + 2]! * 3
    const ux = position[b]! - position[a]!, uy = position[b + 1]! - position[a + 1]!, uz = position[b + 2]! - position[a + 2]!
    const vx = position[c]! - position[a]!, vy = position[c + 1]! - position[a + 1]!, vz = position[c + 2]! - position[a + 2]!
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    for (const i of [a, b, c]) { out[i] = out[i]! + x; out[i + 1] = out[i + 1]! + y; out[i + 2] = out[i + 2]! + z }
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(out[i]!, out[i + 1]!, out[i + 2]!) || 1
    out[i] = out[i]! / l; out[i + 1] = out[i + 1]! / l; out[i + 2] = out[i + 2]! / l
  }
  return out
}

/** Keeps the part of a surface where the field is positive, as a surface of its own. */
export function part(source: Surface, field: Float32Array): Surface {
  const h = halves(source)
  split(h, field)
  const index = h.front.slice(0, h.fronts), known = new Map<number, number>(), kept: number[] = []
  for (let i = 0; i < index.length; i++) {
    let id = known.get(index[i]!)
    if (id === undefined) { id = kept.length; known.set(index[i]!, id); kept.push(index[i]!) }
    index[i] = id
  }
  const data = new Float32Array(kept.length * STRIDE)
  kept.forEach((v, i) => data.set(h.data.subarray(v * STRIDE, (v + 1) * STRIDE), i * STRIDE))
  return { data, index }
}

/** Closes the gap between two surfaces with common topology along the line where the field changes sign. */
export function rim(outer: Surface, inner: Surface, field: Float32Array): Surface {
  const { index } = outer, data: number[] = [], faces: number[] = []
  const at = (s: Surface, i: number, j: number) => {
    const k = field[i]! / (field[i]! - field[j]!), row: number[] = []
    for (let c = 0; c < STRIDE; c++) row.push(s.data[i * STRIDE + c]! + (s.data[j * STRIDE + c]! - s.data[i * STRIDE + c]!) * k)
    return row
  }
  for (let t = 0; t < index.length; t += 3) {
    let i = index[t]!, j = index[t + 1]!, k = index[t + 2]!
    const a = field[i]! >= 0, d = field[j]! >= 0, e = field[k]! >= 0
    if (a === d && d === e) continue
    if (a === d) [i, j, k] = [k, i, j]; else if (a === e) [i, j, k] = [j, k, i]
    const o1 = at(outer, i, j), o2 = at(outer, i, k), d1 = at(inner, i, j), d2 = at(inner, i, k), first = data.length / STRIDE
    for (const v of [o1, o2, d2, d1]) { v[3] = 0; v[4] = -1; v[5] = 0; data.push(...v) }
    faces.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  return { data: Float32Array.from(data), index: Uint32Array.from(faces) }
}

/** Signed distance of every vertex from the cut, positive in the half that faces the viewer. */
export function cutField(position: Float32Array, stride: number, cut: Cut, shift: number, out: Float32Array) {
  const { normal, side, at } = cut
  for (let i = 0, p = 0; i < out.length; i++, p += stride) out[i] = side * (position[p + normal]! - at(position[p + 1]!) - shift)
}

const TETS = [[0, 1, 2, 5], [0, 1, 4, 5], [0, 3, 4, 5]] as const

/**
 * Fills the cut between the three surfaces. A vertex index is a column through the layers, so every triangle spans two
 * prisms; each is cut as three tetrahedra. Enamel and the rest are separate because enamel can be lifted off.
 */
export function fill(model: ToothModel, neck: Float32Array, fields: [Float32Array, Float32Array, Float32Array], cut: Cut, enamel: Face, core: Face) {
  const { index } = model, points = [model.outer, model.dentin, model.pulp], outer = model.outer
  enamel.used = 0; core.used = 0
  const corner = new Float64Array(4 * 8) // x, y, z, depth, height, column x, y, z
  const emit = (to: Face, poly: Float64Array, count: number) => {
    for (let k = 1; k + 1 < count; k++) {
      if ((to.used + 3) * FACE_STRIDE > to.data.length) return
      const a = 0, b = k * 8, c = (k + 1) * 8
      const ux = poly[b]! - poly[a]!, uy = poly[b + 1]! - poly[a + 1]!, uz = poly[b + 2]! - poly[a + 2]!
      const vx = poly[c]! - poly[a]!, vy = poly[c + 1]! - poly[a + 1]!, vz = poly[c + 2]! - poly[a + 2]!
      const facing = cut.normal === 2 ? ux * vy - uy * vx : uy * vz - uz * vy
      const order = facing * cut.side >= 0 ? [a, b, c] : [a, c, b]
      for (const v of order) {
        const o = to.used * FACE_STRIDE, slope = cut.slope(poly[v + 1]!), l = Math.hypot(1, slope), d = to.data
        d[o] = poly[v]!; d[o + 1] = poly[v + 1]!; d[o + 2] = poly[v + 2]!
        d[o + 3] = cut.normal === 0 ? cut.side / l : 0; d[o + 4] = (-cut.side * slope) / l; d[o + 5] = cut.normal === 2 ? cut.side / l : 0
        for (let i = 3; i < 8; i++) d[o + i + 3] = poly[v + i]!
        to.used++
      }
    }
  }
  const upper = new Float64Array(6 * 8), lower = new Float64Array(6 * 8)
  /** Splits a polygon at the neck line: enamel above, root cement below. */
  const divide = (count: number) => {
    let u = 0, l = 0
    for (let i = 0; i < count; i++) {
      const p = i * 8, q = ((i + 1) % count) * 8, hp = corner[p + 4]!, hq = corner[q + 4]!
      const target = hp >= 0 ? upper : lower, at = (hp >= 0 ? u++ : l++) * 8
      for (let c = 0; c < 8; c++) target[at + c] = corner[p + c]!
      if (hp >= 0 !== hq >= 0) {
        const k = hp / (hp - hq), uo = u++ * 8, lo = l++ * 8
        for (let c = 0; c < 8; c++) upper[uo + c] = lower[lo + c] = corner[p + c]! + (corner[q + c]! - corner[p + c]!) * k
      }
    }
    if (u > 2) emit(enamel, upper, u)
    if (l > 2) emit(core, lower, l)
  }
  const put = (slot: number, la: number, a: number, lb: number, b: number) => {
    const fa = fields[la]![a]!, k = fa / (fa - fields[lb]![b]!), o = slot * 8, pa = points[la]!, pb = points[lb]!
    for (let c = 0; c < 3; c++) {
      corner[o + c] = pa[a * 3 + c]! + (pb[b * 3 + c]! - pa[a * 3 + c]!) * k
      corner[o + 5 + c] = outer[a * 3 + c]! + (outer[b * 3 + c]! - outer[a * 3 + c]!) * k
    }
    corner[o + 3] = la + (lb - la) * k; corner[o + 4] = neck[a]! + (neck[b]! - neck[a]!) * k
  }
  const column = [0, 0, 0]
  for (let t = 0; t < index.length; t += 3) {
    // sorted columns give neighbouring prisms the same diagonals
    let a = index[t]!, b = index[t + 1]!, c = index[t + 2]!
    if (a > b) [a, b] = [b, a]
    if (b > c) [b, c] = [c, b]
    if (a > b) [a, b] = [b, a]
    column[0] = a; column[1] = b; column[2] = c
    for (let level = 0; level < 2; level++) {
      const top = fields[level]!, low = fields[level + 1]!
      const s = +(top[a]! >= 0) + +(top[b]! >= 0) + +(top[c]! >= 0) + +(low[a]! >= 0) + +(low[b]! >= 0) + +(low[c]! >= 0)
      if (s === 0 || s === 6) continue
      for (const tet of TETS) {
        const front: number[] = [], back: number[] = []
        for (const n of tet) (fields[level + +(n > 2)]![column[n % 3]!]! >= 0 ? front : back).push(n)
        if (!front.length || !back.length) continue
        const cross = (slot: number, p: number, q: number) => put(slot, level + +(p > 2), column[p % 3]!, level + +(q > 2), column[q % 3]!)
        let count = 3
        if (front.length === 1) back.forEach((n, i) => cross(i, front[0]!, n))
        else if (back.length === 1) front.forEach((n, i) => cross(i, n, back[0]!))
        else { cross(0, front[0]!, back[0]!); cross(1, front[0]!, back[1]!); cross(2, front[1]!, back[1]!); cross(3, front[1]!, back[0]!); count = 4 }
        if (level === 0) divide(count); else emit(core, corner, count)
      }
    }
  }
}

/** Contour of a surface in the cut as segments x1, y1, z1, x2, y2, z2. */
export function contour(position: Float32Array, index: Uint32Array, field: Float32Array): Float32Array {
  const out: number[] = []
  const at = (i: number, j: number) => {
    const k = field[i]! / (field[i]! - field[j]!)
    for (let c = 0; c < 3; c++) out.push(position[i * 3 + c]! + (position[j * 3 + c]! - position[i * 3 + c]!) * k)
  }
  for (let t = 0; t < index.length; t += 3) {
    let i = index[t]!, j = index[t + 1]!, k = index[t + 2]!
    const a = field[i]! >= 0, d = field[j]! >= 0, e = field[k]! >= 0
    if (a === d && d === e) continue
    if (a === d) [i, j, k] = [k, i, j]; else if (a === e) [i, j, k] = [j, k, i]
    at(i, j); at(i, k)
  }
  return Float32Array.from(out)
}

/** Nearest point of a contour. */
export function nearest(segments: Float32Array, p: Vec3): { distance: number; point: Vec3 } {
  let best = Infinity, point: Vec3 = [p[0], p[1], p[2]]
  for (let s = 0; s < segments.length; s += 6) {
    const ax = segments[s]!, ay = segments[s + 1]!, az = segments[s + 2]!, dx = segments[s + 3]! - ax, dy = segments[s + 4]! - ay, dz = segments[s + 5]! - az
    const k = Math.min(1, Math.max(0, ((p[0] - ax) * dx + (p[1] - ay) * dy + (p[2] - az) * dz) / (dx * dx + dy * dy + dz * dz || 1)))
    const x = ax + dx * k, y = ay + dy * k, z = az + dz * k, d = (x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2
    if (d < best) { best = d; point = [x, y, z] }
  }
  return { distance: Math.sqrt(best), point }
}

/** Area enclosed by a contour, mm2. The segments are unordered, so the area is summed from their signed strips. */
function sectionArea(model: ToothModel, surface: Float32Array, normal: 0 | 2, field: Float32Array): number {
  const { index } = model, across = normal === 2 ? 0 : 2
  let area = 0
  for (let t = 0; t < index.length; t += 3) {
    let i = index[t]!, j = index[t + 1]!, k = index[t + 2]!
    const a = field[i]! >= 0, d = field[j]! >= 0, e = field[k]! >= 0
    if (a === d && d === e) continue
    if (a === d) [i, j, k] = [k, i, j]; else if (a === e) [i, j, k] = [j, k, i]
    const kj = field[i]! / (field[i]! - field[j]!), kk = field[i]! / (field[i]! - field[k]!), at = (n: number, m: number, w: number, c: number) => surface[n * 3 + c]! + (surface[m * 3 + c]! - surface[n * 3 + c]!) * w
    const strip = (at(i, j, kj, across) + at(i, k, kk, across)) * (at(i, k, kk, 1) - at(i, j, kj, 1)) * 0.5
    area += field[i]! >= 0 ? strip : -strip
  }
  return Math.abs(area)
}

/**
 * Chooses the cut that shows most of the pulp. It passes through the chamber and bends gently to follow the canals of
 * the roots it opens, the way anatomical atlases draw it.
 */
export function chooseCut(model: ToothModel, axis: CutAxis): Cut {
  const normal: 0 | 2 = axis === 'along' ? 2 : 0, side: 1 | -1 = axis === 'along' ? 1 : (Math.sign(model.mesial) as 1 | -1)
  const low = -model.root, high = model.crown, steps = 48, field = new Float32Array(model.pulp.length / 3)
  const [x0, x1, z0, z1] = model.box, range: [number, number] = normal === 2 ? [z0, z1] : [x0, x1]
  const area = (cut: Cut) => { cutField(model.pulp, 3, cut, 0, field); return sectionArea(model, model.pulp, normal, field) }

  /** Smooth curve through the canals of one group of roots, straight above the chamber. */
  const follow = (group: ToothModel['canals']): Cut => {
    const level = (path: [number, number, number, number][], y: number) => {
      const last = path.length - 1
      if (y >= path[0]![1]) return path[0]![normal]
      if (y <= path[last]![1]) return path[last]![normal]
      let i = 0
      while (i < last - 1 && path[i + 1]![1] > y) i++
      const a = path[i]!, b = path[i + 1]!
      return a[normal] + ((b[normal] - a[normal]) * (y - a[1])) / (b[1] - a[1] || 1)
    }
    const horns = model.horns.length ? model.horns : [[0, model.crown * 0.4, 0] as Vec3], top = horns.reduce((s, h) => s + h[normal], 0) / horns.length, hornY = Math.max(...horns.map((h) => h[1]))
    let values = Array.from({ length: steps + 1 }, (_, i) => {
      const y = low + ((high - low) * i) / steps, start = Math.max(...group.map((c) => c.path[0]![1]))
      const root = group.reduce((s, c) => s + level(c.path, y), 0) / group.length
      const k = Math.min(1, Math.max(0, (y - start) / Math.max(0.5, hornY - start)))
      return group.length > 1 || model.canals.length === 1 ? root + (top - root) * k * 0.5 : root
    })
    for (let pass = 0; pass < 6; pass++) values = values.map((v, i) => (values[Math.max(0, i - 1)]! + 2 * v + values[Math.min(steps, i + 1)]!) / 4)
    const place = (y: number) => { const k = Math.min(steps - 1e-6, Math.max(0, ((y - low) / (high - low)) * steps)), i = Math.floor(k); return [i, k - i] as const }
    return {
      axis, normal, side, range,
      at: (y) => { const [i, k] = place(y); return values[i]! + (values[i + 1]! - values[i]!) * k },
      slope: (y) => { const [i] = place(y); return ((values[i + 1]! - values[i]!) * steps) / (high - low) },
    }
  }
  const groups: ToothModel['canals'][] = [model.canals, ...model.canals.map((c) => [c])]
  for (let i = 0; i < model.canals.length; i++) for (let j = i + 1; j < model.canals.length; j++) groups.push([model.canals[i]!, model.canals[j]!])
  let best = follow(model.canals), most = -1
  for (const g of groups) { const cut = follow(g), a = area(cut); if (a > most) { most = a; best = cut } }
  return best
}
