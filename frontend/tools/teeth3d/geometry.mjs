// Small, dependency-free geometry kit for the offline teeth asset builder.
import fs from 'node:fs'

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = (a) => Math.hypot(a[0], a[1], a[2])
export const norm = (a) => mul(a, 1 / (len(a) || 1))
export const lerp = (a, b, t) => a + (b - a) * t
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

/** Reads an OBJ, maps body axes to viewer axes (x right, y up, z towards the viewer) and welds duplicates. */
export function loadObj(file) {
  const raw = [], faces = []
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const p = line.trim().split(/\s+/)
    if (p[0] === 'v') raw.push([+p[1], +p[3], -p[2]])
    else if (p[0] === 'f') faces.push(p.slice(1).map((s) => parseInt(s, 10) - 1))
  }
  const ids = new Map(), v = []
  const remap = raw.map((q) => {
    const k = q.map((x) => x.toFixed(4)).join()
    if (!ids.has(k)) { ids.set(k, v.length); v.push(q) }
    return ids.get(k)
  })
  const f = []
  for (const g of faces) for (let i = 1; i + 1 < g.length; i++) {
    const t = [remap[g[0]], remap[g[i]], remap[g[i + 1]]]
    if (new Set(t).size === 3) f.push(t)
  }
  return { v, f }
}

/** Signed volume: positive when faces are wound counter-clockwise seen from outside. */
export const volume = ({ v, f }) => f.reduce((s, [a, b, c]) => s + dot(v[a], cross(v[b], v[c])), 0) / 6

export function vertexNormals({ v, f }) {
  const n = v.map(() => [0, 0, 0])
  for (const [a, b, c] of f) {
    const fn = cross(sub(v[b], v[a]), sub(v[c], v[a]))
    for (const i of [a, b, c]) n[i] = add(n[i], fn)
  }
  return n.map(norm)
}

export function neighbours({ v, f }) {
  const s = v.map(() => new Set())
  for (const [a, b, c] of f) { s[a].add(b).add(c); s[b].add(a).add(c); s[c].add(a).add(b) }
  return s.map((x) => [...x])
}

/** Umbrella smoothing of a per-vertex scalar. */
export function smoothScalar(values, nb, iterations) {
  let x = values
  for (let i = 0; i < iterations; i++) x = x.map((q, k) => 0.5 * q + 0.5 * nb[k].reduce((s, j) => s + x[j], 0) / nb[k].length)
  return x
}

export function smoothPoints(v, nb, iterations) {
  let x = v
  for (let i = 0; i < iterations; i++) x = x.map((q, k) => add(mul(q, 0.5), mul(nb[k].reduce((s, j) => add(s, x[j]), [0, 0, 0]), 0.5 / nb[k].length)))
  return x
}

/** Centroid and equivalent radius of the cut of a mesh with the plane dot(p, axis) = level. */
export function slice({ v, f }, axis, level) {
  let sum = [0, 0, 0], total = 0
  for (const t of f) {
    const d = t.map((i) => dot(v[i], axis) - level), pts = []
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3
      if (d[i] < 0 !== d[j] < 0) { const k = d[i] / (d[i] - d[j]); pts.push(add(mul(v[t[i]], 1 - k), mul(v[t[j]], k))) }
    }
    if (pts.length === 2) { const l = len(sub(pts[0], pts[1])); sum = add(sum, mul(add(pts[0], pts[1]), l / 2)); total += l }
  }
  return total ? { centre: mul(sum, 1 / total), perimeter: total } : null
}

/**
 * Closed outlines of the horizontal cut y = level. For each: centroid, area, half widths along x and z (sx, sz), and
 * the half axes a >= b of the equivalent ellipse with the direction [x, z] of the longer one.
 */
export function loops({ v, f }, level) {
  const at = new Map(), next = new Map()
  for (const t of f) {
    const ends = []
    for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3], p = v[a], q = v[b]
      if (p[1] < level === q[1] < level) continue
      const key = a < b ? a * 1e5 + b : b * 1e5 + a, k = (level - p[1]) / (q[1] - p[1])
      at.set(key, add(mul(p, 1 - k), mul(q, k)))
      ends[p[1] < level ? 0 : 1] = key
    }
    if (ends.length === 2) next.set(ends[0], ends[1])
  }
  const out = []
  while (next.size) {
    const pts = []
    let [k] = next.keys()
    while (next.has(k)) { const n = next.get(k); next.delete(k); pts.push(at.get(k)); k = n }
    let area = 0, cx = 0, cz = 0, xx = 0, zz = 0, xz = 0
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length], w = p[0] * q[2] - q[0] * p[2]
      area += w / 2; cx += (p[0] + q[0]) * w; cz += (p[2] + q[2]) * w
      xx += (p[0] * p[0] + p[0] * q[0] + q[0] * q[0]) * w; zz += (p[2] * p[2] + p[2] * q[2] + q[2] * q[2]) * w
      xz += (p[0] * q[2] + 2 * p[0] * p[2] + 2 * q[0] * q[2] + q[0] * p[2]) * w
    })
    if (Math.abs(area) < 1e-6) continue
    cx /= 6 * area; cz /= 6 * area
    xx = Math.max(xx / (12 * area) - cx * cx, 1e-6); zz = Math.max(zz / (12 * area) - cz * cz, 1e-6); xz = xz / (24 * area) - cx * cz
    const mean = (xx + zz) / 2, spread = Math.hypot((xx - zz) / 2, xz), turn = Math.atan2(2 * xz, xx - zz) / 2
    out.push({
      centre: [cx, level, cz], area: Math.abs(area), sx: 2 * Math.sqrt(xx), sz: 2 * Math.sqrt(zz),
      a: 2 * Math.sqrt(mean + spread), b: 2 * Math.sqrt(Math.max(mean - spread, 1e-6)), dir: [Math.cos(turn), Math.sin(turn)],
    })
  }
  return out
}

/** Median-split BVH over triangles, enough for offline ray casting. */
export class Bvh {
  constructor(meshes) {
    this.t = []
    for (const { v, f } of meshes) for (const [a, b, c] of f) this.t.push([v[a], v[b], v[c]])
    this.root = this.build(this.t.map((_, i) => i))
  }
  build(ids) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
    for (const i of ids) for (const p of this.t[i]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]) }
    if (ids.length <= 6) return { lo, hi, ids }
    const ax = [0, 1, 2].sort((a, b) => (hi[b] - lo[b]) - (hi[a] - lo[a]))[0]
    const c = (i) => this.t[i][0][ax] + this.t[i][1][ax] + this.t[i][2][ax]
    ids.sort((a, b) => c(a) - c(b))
    const m = ids.length >> 1
    return { lo, hi, a: this.build(ids.slice(0, m)), b: this.build(ids.slice(m)) }
  }
  /** Calls hit(t) for every intersection with 0 < t < max; hit may return a smaller max. */
  cast(o, d, max, hit) {
    const inv = [1 / d[0], 1 / d[1], 1 / d[2]], stack = [this.root]
    while (stack.length) {
      const n = stack.pop()
      let t0 = 0, t1 = max
      for (let k = 0; k < 3; k++) {
        const a = (n.lo[k] - o[k]) * inv[k], b = (n.hi[k] - o[k]) * inv[k]
        t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b))
      }
      if (t0 > t1) continue
      if (!n.ids) { stack.push(n.a, n.b); continue }
      for (const i of n.ids) {
        const [A, B, C] = this.t[i], e1 = sub(B, A), e2 = sub(C, A), p = cross(d, e2), det = dot(e1, p)
        if (Math.abs(det) < 1e-12) continue
        const s = sub(o, A), u = dot(s, p) / det
        if (u < 0 || u > 1) continue
        const q = cross(s, e1), w = dot(d, q) / det
        if (w < 0 || u + w > 1) continue
        const t = dot(e2, q) / det
        if (t > 1e-4 && t < max) { const m = hit(t); if (m !== undefined) max = m }
      }
    }
  }
  nearest(o, d, max) { let r = Infinity; this.cast(o, d, max, (t) => (r = t)); return r }
  farthest(o, d, max) { let r = -1; this.cast(o, d, max, (t) => { if (t > r) r = t; return undefined }); return r }
}

/** Cosine-weighted hemisphere directions around n (deterministic Fibonacci spiral). */
export function hemisphere(n, count) {
  const h = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], a = norm(cross(h, n)), b = cross(n, a), out = []
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt((i + 0.5) / count), phi = i * 2.399963229728653
    out.push(add(add(mul(a, r * Math.cos(phi)), mul(b, r * Math.sin(phi))), mul(n, Math.sqrt(1 - r * r))))
  }
  return out
}

/** Ambient visibility (1 = open) with a linear distance fall-off, so only close surfaces darken. */
export function visibility(bvh, p, n, rays, reach) {
  const o = add(p, mul(n, 0.04))
  let s = 0
  for (const d of hemisphere(n, rays)) { const t = bvh.nearest(o, d, reach); s += t === Infinity ? 1 : t / reach }
  return s / rays
}

/** Natural-parameter Catmull-Rom curve through points, re-parametrised by arc length. */
export class Curve {
  constructor(points) {
    this.s = [0]; this.p = []
    const at = (i) => points[clamp(i, 0, points.length - 1)]
    for (let i = 0; i + 1 < points.length; i++) for (let k = 0; k < 64; k++) {
      const t = k / 64, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2)
      this.p.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)))
    }
    this.p.push(at(points.length - 1))
    for (let i = 1; i < this.p.length; i++) this.s.push(this.s[i - 1] + len(sub(this.p[i], this.p[i - 1])))
    this.length = this.s.at(-1)
  }
  at(u) {
    const n = this.p.length
    if (u <= 0) return add(this.p[0], mul(norm(sub(this.p[1], this.p[0])), u))
    if (u >= this.length) return add(this.p[n - 1], mul(norm(sub(this.p[n - 1], this.p[n - 9])), u - this.length))
    let i = 1
    while (this.s[i] < u) i++
    const t = (u - this.s[i - 1]) / (this.s[i] - this.s[i - 1])
    return add(mul(this.p[i - 1], 1 - t), mul(this.p[i], t))
  }
  tangent(u, h = 1.5) { return norm(sub(this.at(u + h), this.at(u - h))) }
  /** Arc length of the curve point closest to p (in the horizontal plane). */
  project(p) {
    let best = 0, d = 1e9
    for (let i = 0; i < this.p.length; i++) { const q = Math.hypot(this.p[i][0] - p[0], this.p[i][2] - p[2]); if (q < d) { d = q; best = this.s[i] } }
    return best
  }
}
