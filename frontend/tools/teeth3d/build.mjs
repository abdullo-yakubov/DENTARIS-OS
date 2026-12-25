// Offline builder of the 3D teeth asset. Usage (from frontend/):
//   node tools/teeth3d/build.mjs <dir with BodyParts3D OBJ files> <output .bin> [--report]
//
// Input: BodyParts3D 4.0 "isa" polygon data (CC BY 4.0, The Database Center for Life Science). Only the
// right half is read, because the source arch is mirror-symmetric; the viewer mirrors it for the left side.
// Every tooth is normalised to average textbook dimensions, so lengths and shares shown in the UI are those of an
// average tooth. The source has outer surfaces only: interior.mjs models the dentin-enamel junction and the pulp.
// Third molars and primary teeth do not exist in the source. They are warped from the closest permanent
// tooth and flagged `derived`, so the UI can say so.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import {
  add, Bvh, clamp, cross, Curve, dot, len, lerp, loadObj, loops, mul, neighbours, norm, slice, smooth, smoothPoints,
  smoothScalar, sub, vertexNormals, visibility, volume,
} from './geometry.mjs'

const [, , sourceDir, outFile, flag] = process.argv
if (!sourceDir || !outFile) { console.error('usage: build.mjs <obj dir> <out.bin> [--report]'); process.exit(1) }

const SOURCE = {
  11: 'FJ1279', 12: 'FJ1280', 13: 'FJ1281', 14: 'FJ1277', 15: 'FJ1278', 16: 'FJ1276', 17: 'FJ1275',
  41: 'FJ1272', 42: 'FJ1273', 43: 'FJ1274', 44: 'FJ1269', 45: 'FJ1271', 46: 'FJ1268', 47: 'FJ1270',
}
const MIDLINE_X = -0.64
const SCALE = 0.88 // source arch length to the summed textbook mesiodistal widths, both jaws

// Average dimensions, mm: crown height, root length, mesiodistal width, buccolingual width, proximal rise of the
// cervical line. Rounded textbook averages (docs/research/SOURCES.md); UNVALIDATED until a dentist signs them off.
const DIM = {
  11: [10.5, 13, 8.5, 7, 3], 12: [9, 13, 6.5, 6, 2.6], 13: [10, 17, 7.5, 8, 2.1], 14: [8.5, 14, 7, 9, 1], 15: [8.5, 14, 7, 9, 0.9],
  16: [7.5, 12.5, 10, 11, 0.8], 17: [7, 11.5, 9, 11, 0.8], 18: [6.5, 10.5, 8.5, 10, 0.8],
  41: [9, 12.5, 5, 6, 2.6], 42: [9.5, 14, 5.5, 6.5, 2.6], 43: [11, 16, 7, 7.5, 2], 44: [8.5, 14, 7, 7.5, 0.9], 45: [8, 14.5, 7, 8, 0.8],
  46: [7.5, 14, 11, 10.5, 0.8], 47: [7, 13, 10.5, 10, 0.8], 48: [7, 11, 10, 9.5, 0.8],
  51: [6, 10, 6.5, 5, 1.6], 52: [5.6, 10.2, 5.1, 4, 1.5], 53: [6.5, 12.5, 7, 7, 1.4], 54: [5.1, 10, 7.3, 8.5, 0.7], 55: [5.7, 11, 8.2, 10, 0.7],
  81: [5, 9, 4.2, 4, 1.5], 82: [5.2, 10, 4.1, 4, 1.5], 83: [6, 11.5, 5, 4.8, 1.3], 84: [6, 9.8, 7.7, 7, 0.7], 85: [5.5, 11.3, 9.9, 8.7, 0.7],
}
const DERIVED = { 18: 17, 48: 47, 51: 11, 52: 12, 53: 13, 54: 16, 55: 16, 81: 41, 82: 42, 83: 43, 84: 46, 85: 46 }
const ARCHES = [
  { id: 'upperPermanent', upper: true, teeth: [11, 12, 13, 14, 15, 16, 17, 18] },
  { id: 'lowerPermanent', upper: false, teeth: [41, 42, 43, 44, 45, 46, 47, 48] },
  { id: 'upperPrimary', upper: true, teeth: [51, 52, 53, 54, 55] },
  { id: 'lowerPrimary', upper: false, teeth: [81, 82, 83, 84, 85] },
]
const isUpper = (n) => { const q = Math.floor(n / 10); return q === 1 || q === 5 }
const isMolar = (n) => (n > 50 ? n % 10 >= 4 : n % 10 >= 6)
const mirror = (p) => [-p[0], p[1], p[2]]
const log = (...a) => { if (flag === '--report') console.log(...a) }

// ---------------------------------------------------------------- 1. load, level the occlusal plane, centre
const raw = {}
for (const [n, id] of Object.entries(SOURCE)) {
  const m = loadObj(path.join(sourceDir, `${id}.obj`))
  m.v = m.v.map((p) => [p[0] - MIDLINE_X, p[1], p[2]])
  if (volume(m) < 0) m.f = m.f.map(([a, b, c]) => [a, c, b])
  raw[n] = m
}
const tip = (n) => raw[n].v.reduce((a, b) => ((isUpper(n) ? b[1] < a[1] : b[1] > a[1]) ? b : a))
const slope = (a, b) => (tip(a)[1] - tip(b)[1]) / (tip(a)[2] - tip(b)[2])
const tilt = (Math.atan(slope(11, 17)) + Math.atan(slope(41, 47))) / 2
const ct = Math.cos(tilt), st = Math.sin(tilt)
for (const m of Object.values(raw)) m.v = m.v.map(([x, y, z]) => [x, y * ct - z * st, y * st + z * ct])
const yOcc = (tip(16)[1] + tip(46)[1]) / 2
const zMid = (Math.max(...raw[11].v.map((p) => p[2])) + Math.min(...raw[17].v.map((p) => p[2]))) / 2
for (const m of Object.values(raw)) m.v = m.v.map(([x, y, z]) => [x, y - yOcc, z - zMid])
log('occlusal tilt, deg', (tilt * 180 / Math.PI).toFixed(2))

// ---------------------------------------------------------------- 2. arch curve and per-tooth frames
/** Symmetric arch curve through right-side points; arc length 0 is the midline, positive goes distally. */
function archCurve(points) {
  const c = new Curve([...points.map(mirror).reverse(), ...points]), u0 = c.length / 2
  return {
    half: u0, at: (u) => c.at(u0 + u), project: (p) => c.project(p) - u0,
    tangent: (u) => { const t = c.tangent(u0 + u); return norm([t[0], 0, t[2]]) },
    outward(u) { const t = this.tangent(u); return norm([-(-t[2]), 0, -t[0]]) },
  }
}

function cervixAndAxis(n) {
  const m = raw[n], occ = isUpper(n) ? [0, -1, 0] : [0, 1, 0], [crown, root] = DIM[n]
  let axis = occ, top, cej
  for (let i = 0; i < 6; i++) {
    const h = m.v.map((p) => dot(p, axis)), hi = Math.max(...h), total = hi - Math.min(...h)
    top = hi; cej = hi - (total * crown) / (crown + root)
    const a = slice(m, axis, cej + (hi - cej) * 0.55).centre, b = slice(m, axis, cej - total * (isMolar(n) ? 0.12 : 0.3)).centre
    axis = norm(add(mul(norm(sub(a, b)), isMolar(n) ? 0.45 : 0.85), mul(occ, isMolar(n) ? 0.55 : 0.15)))
  }
  return { axis, centre: slice(m, axis, cej).centre, crown: top - cej }
}
const geo = Object.fromEntries(Object.keys(SOURCE).map((n) => [n, cervixAndAxis(+n)]))

function frameFrom(axis, outward) {
  const ey = axis, ez = norm(sub(outward, mul(ey, dot(outward, ey)))), ex = cross(ey, ez)
  return { ex, ey, ez }
}
const toLocal = (fr, o) => (p) => { const d = sub(p, o); return [dot(d, fr.ex), dot(d, fr.ey), dot(d, fr.ez)] }
const toWorld = (fr, o) => (p) => add(o, add(add(mul(fr.ex, p[0]), mul(fr.ey, p[1])), mul(fr.ez, p[2])))

/** Crown extents in the local frame. */
function measure(v) {
  const c = v.filter((p) => p[1] > 0.3)
  const x = c.map((p) => p[0]), z = c.map((p) => p[2])
  return {
    x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z),
    crown: Math.max(...v.map((p) => p[1])), root: -Math.min(...v.map((p) => p[1])),
  }
}

const teeth = {}
for (const arch of ARCHES.slice(0, 2)) {
  const own = arch.teeth.filter((n) => SOURCE[n]), curve = archCurve(own.map((n) => geo[n].centre))
  for (const n of own) {
    const g = geo[n], u = curve.project(g.centre), fr = frameFrom(g.axis, curve.outward(u))
    let v = raw[n].v.map(toLocal(fr, g.centre))
    // Counteracts the softening of the runtime Loop subdivision and brings out cusps and fissures.
    const nb = neighbours({ v, f: raw[n].f }), soft = smoothPoints(v, nb, 3)
    v = v.map((p, i) => add(p, mul(sub(p, soft[i]), lerp(0.25, isMolar(n) || n % 10 >= 4 ? 0.75 : 0.35, smooth(0.3, 0.7, p[1] / g.crown)))))
    teeth[n] = { n, v, f: raw[n].f, nb, fr, o: g.centre, src: n }
  }
  // Textbook dimensions tooth by tooth. The biting edges keep their level and the contacts keep their gaps, so the
  // teeth slide along the arch by the difference in width.
  let last = null
  const placed = own.map((n) => {
    const t = teeth[n], m = measure(t.v), u = curve.project(t.o), w = m.x1 - m.x0
    const at = last ? last.to + SCALE * (u - last.u - (w + last.w) / 2) + (DIM[n][2] + DIM[last.n][2]) / 2 : (u * DIM[n][2]) / w
    last = { n, u, w, to: at }
    return { t, m, u, to: at / SCALE }
  })
  for (const { t, m, u, to } of placed) {
    const [crown, root, md, bl] = DIM[t.n], a = curve.outward(u), b = curve.outward(to), turn = Math.atan2(a[2] * b[0] - a[0] * b[2], a[0] * b[0] + a[2] * b[2])
    const spin = (p) => [p[0] * Math.cos(turn) + p[2] * Math.sin(turn), p[1], -p[0] * Math.sin(turn) + p[2] * Math.cos(turn)]
    t.v = t.v.map(([x, y, z]) => [(x * md) / (m.x1 - m.x0), y * (y > 0 ? crown / m.crown : root / m.root), (z * bl) / (m.z1 - m.z0)])
    t.fr = { ex: spin(t.fr.ex), ey: spin(t.fr.ey), ez: spin(t.fr.ez) }
    const moved = sub(curve.at(to), curve.at(u))
    t.o = add(mul(add(t.o, [moved[0], 0, moved[2]]), SCALE), mul(t.fr.ey, SCALE * m.crown - crown))
    log(t.n, 'scale MD', (md / (m.x1 - m.x0)).toFixed(2), 'BL', (bl / (m.z1 - m.z0)).toFixed(2), 'crown', (crown / m.crown).toFixed(2), 'shift', ((to - u) * SCALE).toFixed(2))
  }
}

/** Level where the roots of the source molars part, moved up to its average depth below the neck, mm. */
const FURCATION = { 16: 4.1, 46: 3.9, 47: 4.1 }
for (const [n, target] of Object.entries(FURCATION)) {
  const t = teeth[n], { root } = measure(t.v)
  let from = 2
  while (loops(t, -from).filter((l) => l.area > 0.5).length < 2) from += 0.05
  const [m0, m1, m2] = [0.75, 0.85, 1.4], hermite = (s, a, b, da, db) => a * (1 + 2 * s) * (1 - s) ** 2 + da * s * (1 - s) ** 2 + b * s * s * (3 - 2 * s) - db * s * s * (1 - s)
  const deeper = (d) => (d < from ? hermite(d / from, 0, target, m0 * from, m1 * from) : hermite((d - from) / (root - from), target, root, m1 * (root - from), m2 * (root - from)))
  t.v = t.v.map(([x, y, z]) => [x, y < 0 ? -deeper(-y) : y, z])
  log(n, 'furcation', from.toFixed(2), '->', target)
}

// ---------------------------------------------------------------- 3. derived teeth
/** Warps a source crown and root to target dimensions; primary teeth get a tighter neck and flared molar roots. */
function warp(srcN, n) {
  const s = teeth[srcN], m = measure(s.v), [crown, root, md, bl] = DIM[n], primary = n > 50
  const kx = md / (m.x1 - m.x0), kz = bl / (m.z1 - m.z0), ky = crown / m.crown, kr = root / m.root
  return s.v.map(([x, y, z]) => {
    const yy = y * (y > 0 ? ky : kr), down = clamp(-yy / root)
    const neck = primary ? 1 - 0.1 * Math.exp(-(((yy - 0.2) / 1.3) ** 2)) : 1
    const flare = primary && isMolar(n) ? 1 + 0.3 * smooth(0.05, 0.6, down) - 0.12 * smooth(0.65, 1, down) : 1
    return [x * kx * neck * flare, yy, z * kz * neck * flare]
  })
}
const width = (n) => { const m = measure(teeth[n].v); return m.x1 - m.x0 }

for (const [n, src] of [[18, 17], [48, 47]]) {
  const prev = teeth[src], own = ARCHES[n === 18 ? 0 : 1].teeth.filter((k) => SOURCE[k])
  const curve = archCurve(own.map((k) => teeth[k].o)), v = warp(src, n)
  teeth[n] = { n, v, f: prev.f, nb: prev.nb, src }
  const step = (width(src) + width(n)) / 2 - 0.1, u = curve.project(prev.o), dir = curve.tangent(u)
  const inward = mul(curve.outward(u), -0.35)
  teeth[n].o = add(add(prev.o, mul(norm(add(dir, mul(inward, 0.3))), step)), [0, 0.8, 0])
  teeth[n].fr = frameFrom(prev.fr.ey, norm(add(curve.outward(u), mul(dir, 0.1))))
}

/** Primary teeth stand edge to edge along the front part of the permanent crown curve, with a flat bite. */
for (const arch of ARCHES.slice(2)) {
  const base = ARCHES[arch.upper ? 0 : 1].teeth.slice(0, 7)
  const curve = archCurve(base.map((k) => toWorld(teeth[k].fr, teeth[k].o)([0, measure(teeth[k].v).crown * 0.45, 0])))
  let u = 0.1
  for (const n of arch.teeth) {
    const src = DERIVED[n], v = warp(src, n), m = measure(v), w = m.x1 - m.x0
    const at = curve.at(u + w / 2), out = curve.outward(u + w / 2), occ = arch.upper ? [0, -1, 0] : [0, 1, 0]
    const axis = norm(add(occ, mul(out, isMolar(n) ? (arch.upper ? 0.06 : -0.08) : 0.12)))
    const fr = frameFrom(axis, out), overbite = n % 10 <= 3 ? (arch.upper ? -1.4 : 0.9) : 0
    const o = [at[0], 0, at[2]], reach = Math.max(...v.map((p) => toWorld(fr, o)(p)[1] * occ[1]))
    o[1] = -reach * occ[1] + overbite - occ[1] * 0.15
    const shift = add(mul(fr.ex, -(m.x0 + m.x1) / 2), mul(fr.ez, -(m.z0 + m.z1) / 2))
    teeth[n] = { n, v, f: teeth[src].f, nb: teeth[src].nb, src, fr, o: add(add(o, [shift[0], 0, shift[2]]), mul(out, arch.upper ? -0.6 : -0.9)) }
    u += w + 0.12
  }
}

// ---------------------------------------------------------------- 4. gingiva
const world = (n) => { const t = teeth[n], w = toWorld(t.fr, t.o); return { v: t.v.map(w), f: t.f } }
const mirrored = (m) => ({ v: m.v.map(mirror), f: m.f.map(([a, b, c]) => [a, c, b]) })
const gauss = (row, sigma, reflect) => {
  const r = Math.ceil(sigma * 3), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma))), n = row.length
  return row.map((_, i) => {
    let s = 0, t = 0
    for (let k = -r; k <= r; k++) { let j = i + k; if (j < 0) j = reflect ? -j : 0; j = Math.min(j, n - 1); s += row[j] * w[k + r]; t += w[k + r] }
    return s / t
  })
}
const smax = (a, b, k = 1.6) => Math.log(Math.exp(a * k) + Math.exp(b * k)) / k

function buildGum(arch) {
  const occ = arch.upper ? -1 : 1, list = arch.teeth, primary = list[0] > 50
  const curve = archCurve(list.map((n) => teeth[n].o)), bvh = new Bvh(list.flatMap((n) => { const m = world(n); return [m, mirrored(m)] }))
  const du = 0.6, tail = primary ? 4 : 5.5
  const info = list.map((n) => { const m = measure(teeth[n].v); return { n, u: curve.project(teeth[n].o), half: (m.x1 - m.x0) / 2, crown: m.crown, root: m.root, y: teeth[n].o[1] } })
  const last = info.at(-1), uTooth = last.u + last.half - 0.6, uEnd = uTooth + tail
  const cols = Math.round(uEnd / du), U = Array.from({ length: cols + 1 }, (_, i) => (i * uEnd) / cols)

  // Boundaries between neighbouring teeth, then the scalloped margin with papillae at the boundaries.
  const edges = [0, ...info.slice(1).map((t, i) => (info[i].u + info[i].half + t.u - t.half) / 2), last.u + last.half]
  const papilla = edges.map((_, i) => 0.42 * Math.min((info[i - 1] ?? info[0]).crown, (info[i] ?? last).crown) * (i === info.length ? 0.55 : 1))
  const locate = (u) => { let i = 0; while (i < info.length - 1 && u > edges[i + 1]) i++; return i }
  const margin = (rest, power) => gauss(U.map((u) => {
    const i = locate(u), t = info[i], q = u < t.u ? (t.u - u) / (t.u - edges[i] || 1) : (u - t.u) / (edges[i + 1] - t.u)
    const pap = u < t.u ? papilla[i] : papilla[i + 1]
    return lerp(rest, pap, Math.min(q, 1) ** power)
  }), 0.7, true)
  const mB = margin(primary ? 0.7 : 0.9, 2.7), mL = margin(primary ? 0.8 : 1.1, 2.4)
  const base = gauss(U.map((u) => { const near = info.filter((t) => Math.abs(t.u - u) < 9); return Math.max(...(near.length ? near : [last]).map((t) => t.root)) + 1.6 }), 7, true)
  const cej = gauss(U.map((u) => curve.at(u)[1]), 3, true)

  // Outermost tooth surface on both sides of the arch, on a regular height grid relative to the cervix.
  const oTop = 7, oStep = 0.5, rows = Math.ceil((oTop + Math.max(...base) + 1) / oStep) + 1
  const extent = (side) => {
    const grid = []
    for (let r = 0; r < rows; r++) {
      const o = oTop - r * oStep
      const line = U.map((u, i) => {
        const c = curve.at(u), t = bvh.farthest([c[0], cej[i] + occ * o, c[2]], mul(curve.outward(u), side), side > 0 ? 9 : 8.5)
        return t < 0 ? NaN : t
      })
      const known = line.map((x, i) => [x, i]).filter(([x]) => !Number.isNaN(x))
      const filled = line.map((x, i) => {
        if (!Number.isNaN(x)) return x
        const a = known.filter(([, k]) => k < i).at(-1), b = known.find(([, k]) => k > i)
        if (a && b) return Math.min(lerp(a[0], b[0], (i - a[1]) / (b[1] - a[1])), 6)
        return (a ?? b ?? [0])[0]
      })
      grid.push(gauss(filled, 1.1, true))
    }
    const vertical = U.map((_, i) => gauss(grid.map((g) => g[i]), 1.1, false))
    return (i, o) => { const r = clamp((oTop - o) / oStep, 0, rows - 1.001), k = Math.floor(r); return lerp(vertical[i][k], vertical[i][k + 1], r - k) }
  }
  const eB = extent(1), eL = extent(-1)

  const NB = 18, NC = 5, NU = 3, points = [], depth = []
  U.forEach((u, i) => {
    const c = curve.at(u), out = curve.outward(u), post = smooth(12, 34, u)
    const q = clamp((u - uTooth) / (uEnd - uTooth)), shrink = Math.sqrt(1 - Math.min(q, 0.995) ** 2.4)
    const place = (w, o, d) => {
      const drop = lerp(0, 2.2, smooth(0, 0.9, q)), mid = -base[i] * 0.45, oo = mid + (Math.min(o, o - drop * smooth(mid, 1, o)) - mid) * shrink
      points.push([c[0] + out[0] * w * shrink, cej[i] + occ * oo, c[2] + out[2] * w * shrink]); depth.push(d)
    }
    const flank = (e, m, side) => {
      const total = m + base[i], r = 3
      return Array.from({ length: NB }, (_, k) => {
        const d = total * (k / (NB - 1)) ** 1.7, o = m - d
        const roll = 0.95 * Math.sqrt(1 - (1 - Math.min(d / 1.7, 1)) ** 2) - 0.12
        const body = (side > 0 ? lerp(3.1, 5.2, post) + 0.13 * d : lerp(3.6, 4.6, post) + 0.14 * d)
        let w = e(i, o) + roll
        w = lerp(w, smax(w, body), smooth(1.2, 5, d))
        const b = clamp((d - (total - r)) / r)
        return [w - r * 0.75 * (1 - Math.sqrt(1 - b * b)), o, d]
      })
    }
    const B = flank(eB, mB[i], 1), L = flank(eL, mL[i], -1)
    for (const [w, o, d] of [...B].reverse()) place(w, o, d)
    for (let k = 1; k <= NC; k++) { const t = k / (NC + 1); place(lerp(B[0][0], -L[0][0], t), lerp(mB[i], mL[i], t) - 0.9 * Math.sin(Math.PI * t), 0) }
    for (const [w, o, d] of L) place(-w, o, d)
    for (let k = 1; k <= NU; k++) { const t = k / (NU + 1); place(lerp(-L.at(-1)[0], B.at(-1)[0], t), -base[i], 30) }
  })
  const ring = NB * 2 + NC + NU, f = []
  for (let i = 0; i < cols; i++) for (let k = 0; k < ring; k++) {
    const a = i * ring + k, b = i * ring + ((k + 1) % ring), c = a + ring, d = b + ring
    f.push([a, b, c], [b, d, c])
  }
  const mesh = { v: points, f }
  if (volume(mesh) < 0) mesh.f = f.map(([a, b, c]) => [a, c, b])
  log(arch.id, 'gum', points.length, 'verts, ring', ring, 'columns', cols + 1)
  return { ...mesh, depth, ring, cols: cols + 1, bvh }
}

// ---------------------------------------------------------------- 5. inner layers and shading
/** Runs interior.mjs for every tooth on several threads while this one computes the shading. */
const queue = Object.values(teeth), inside = Promise.all(Array.from({ length: Math.min(8, os.availableParallelism()) }, async () => {
  for (let t = queue.shift(); t; t = queue.shift()) {
    const { crown, root } = measure(t.v), { n, v, f, nb } = t
    Object.assign(t, await new Promise((done, fail) => {
      new Worker(new URL('./interior.mjs', import.meta.url), { workerData: { n, v, f, nb, crown, root, mesial: isUpper(n) ? -1 : 1, rise: DIM[n][4] } }).once('message', done).once('error', fail)
    }))
  }
}))

const gums = {}
for (const arch of ARCHES) {
  const gum = buildGum(arch), gumBvh = new Bvh([gum, mirrored(gum)])
  const gumN = vertexNormals(gum), both = new Bvh([gum, mirrored(gum), ...arch.teeth.flatMap((n) => { const m = world(n); return [m, mirrored(m)] })])
  gums[arch.id] = { ...gum, ao: gum.v.map((p, i) => visibility(both, p, gumN[i], 40, 5)) }
  for (const n of arch.teeth) {
    const t = teeth[n], w = world(n), nn = vertexNormals(w), k = arch.teeth.indexOf(n)
    const next = [arch.teeth[k - 1], arch.teeth[k + 1]].filter(Boolean).map(world)
    if (k === 0) next.push(mirrored(w))
    const self = new Bvh([w]), near = new Bvh(next)
    t.aoSelf = smoothScalar(w.v.map((p, i) => visibility(self, p, nn[i], 48, 3.2)), t.nb, 1)
    t.aoNear = smoothScalar(w.v.map((p, i) => visibility(near, p, nn[i], 40, 4)), t.nb, 1)
    t.aoGum = smoothScalar(w.v.map((p, i) => visibility(gumBvh, p, nn[i], 32, 3)), t.nb, 1)
  }
}
await inside
for (const { n, share, canals, report } of Object.values(teeth)) {
  const total = Object.values(share).reduce((x, y) => x + y)
  log(n, 'volume', total.toFixed(0), Object.entries(share).map(([k, x]) => `${k} ${x.toFixed(1)} (${((100 * x) / total).toFixed(1)}%)`).join(', '),
    'pulp target', report.target.toFixed(1), 'size', report.size.toFixed(2), 'canals', canals.map((c) => c.name || '-').join(), 'lost', report.lost)
}

// ---------------------------------------------------------------- 6. pack
const chunks = []
let offset = 0
function push(typed) {
  const b = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength), at = offset, pad = (4 - (b.length % 4)) % 4
  chunks.push(b, Buffer.alloc(pad)); offset += b.length + pad
  return at
}
const quantise = (v) => {
  const s = Math.max(...v.flat().map(Math.abs)) / 32767
  return { scale: s, data: Int16Array.from(v.flat(), (x) => Math.round(x / s)) }
}
const byte = (x) => Math.round(clamp(x) * 255)
const round = (x, d = 5) => +x.toFixed(d)
function quaternion({ ex, ey, ez }) {
  const m = [ex, ey, ez], tr = ex[0] + ey[1] + ez[2]
  let q
  if (tr > 0) { const s = 2 * Math.sqrt(1 + tr); q = [(ey[2] - ez[1]) / s, (ez[0] - ex[2]) / s, (ex[1] - ey[0]) / s, s / 4] }
  else {
    const i = [0, 1, 2].sort((a, b) => m[b][b] - m[a][a])[0], j = (i + 1) % 3, k = (i + 2) % 3
    const s = 2 * Math.sqrt(1 + m[i][i] - m[j][j] - m[k][k]); q = [0, 0, 0, 0]
    q[i] = s / 4; q[j] = (m[i][j] + m[j][i]) / s; q[k] = (m[i][k] + m[k][i]) / s; q[3] = (m[j][k] - m[k][j]) / s
  }
  return q
}

const header = { version: 3, source: 'BodyParts3D 4.0 (CC BY 4.0), modified', teeth: [], gums: [] }
const indexAt = {}
for (const n of Object.keys(SOURCE)) indexAt[n] = push(Uint16Array.from(teeth[n].f.flat()))
for (const arch of ARCHES) {
  for (const n of arch.teeth) {
    const t = teeth[n], m = measure(t.v), pos = quantise(t.v), dej = quantise(t.dentin), pul = quantise(t.pulp), mesial = arch.upper ? -1 : 1
    if (Math.abs(len(t.fr.ex) - 1) > 1e-6 || Math.abs(dot(t.fr.ex, t.fr.ey)) > 1e-6) throw new Error(`bad frame ${n}`)
    header.teeth.push({
      fdi: n, source: +t.src, derived: t.src !== n, vertices: t.v.length, faces: t.f.length, index: indexAt[t.src],
      position: push(pos.data), positionScale: pos.scale, dentin: push(dej.data), dentinScale: dej.scale, pulp: push(pul.data), pulpScale: pul.scale,
      shade: push(Uint8Array.from(t.v.flatMap((_, i) => [byte(t.aoSelf[i]), byte(t.aoNear[i]), byte(t.aoGum[i]), byte(0.5 + t.above[i] / 4)]))), // last: height above the cervical line, +-2 mm
      origin: t.o.map((x) => round(x, 3)), rotation: quaternion(t.fr).map((x) => round(x, 6)), mesial,
      crown: round(m.crown, 2), root: round(m.root, 2), box: [m.x0, m.x1, m.z0, m.z1].map((x) => round(x, 2)), cervicalRise: DIM[n][4],
      volume: Object.fromEntries(Object.entries(t.share).map(([k, x]) => [k, round(x, 1)])),
      floor: t.floor === undefined ? null : round(t.floor, 2), horns: t.horns.map((q) => q.map((x) => round(x, 2))),
      canals: t.canals.map((c) => ({ name: c.name, path: c.path.map((q) => q.map((x) => round(x, 2))) })),
    })
  }
  const g = gums[arch.id], pos = quantise(g.v)
  header.gums.push({
    arch: arch.id, columns: g.cols, ring: g.ring, position: push(pos.data), positionScale: pos.scale,
    shade: push(Uint8Array.from(g.v.flatMap((_, i) => [byte(g.ao[i]), byte(g.depth[i] / 12)]))), swapped: g.f[0][1] !== 1,
  })
}
const json = Buffer.from(JSON.stringify(header)), jsonPad = (4 - (json.length % 4)) % 4
const head = Buffer.alloc(8)
head.write('DT3D', 0, 'latin1'); head.writeUInt32LE(json.length + jsonPad, 4)
fs.mkdirSync(path.dirname(outFile), { recursive: true })
fs.writeFileSync(outFile, Buffer.concat([head, json, Buffer.alloc(jsonPad, 32), ...chunks]))
console.log(`wrote ${outFile}: ${(fs.statSync(outFile).size / 1024).toFixed(0)} KB, ${header.teeth.length} teeth, ${header.gums.length} gums`)
