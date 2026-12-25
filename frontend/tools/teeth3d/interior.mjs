// Models the inside of a tooth from its outer surface: the dentin-enamel junction and the pulp with its horns and
// root canals. Both surfaces keep the topology of the outer one, so a vertex is a column running from the outside
// to the pulp and the viewer can cut the tooth with any plane. The columns follow the field lines of a potential
// between the outer surface and the pulp, much like the dentinal tubules do.
import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import { add, clamp, Curve, len, lerp, loops, mul, norm, smooth, smoothScalar, sub, vertexNormals, volume } from './geometry.mjs'
import { stencil, subdivide } from '../../src/features/clinical/teeth3d/subdivide.ts'

const H = 0.25 // grid step, mm
const position = (n) => n % 10
const isUpper = (n) => { const q = Math.floor(n / 10); return q === 1 || q === 5 }
export const isMolar = (n) => (n > 50 ? position(n) >= 4 : position(n) >= 6)

/** Enamel thickness, mm: on the crown wall and over the cusps or the incisal edge (docs/research/SOURCES.md). */
const enamelOf = (n) => {
  const p = position(n)
  if (n > 50) return p <= 2 ? [0.45, 0.6] : p === 3 ? [0.55, 0.8] : [0.85, 1.05]
  if (p <= 2) return isUpper(n) ? [0.85, 1.2] : [0.7, 1]
  return p === 3 ? [1, 1.5] : p <= 5 ? [1.2, 1.9] : [1.45, 2.2]
}
/** Pulp volume of an average adult tooth, mm3; primary teeth: share of the tooth volume (an assumption). */
const PULP = { 11: 12.4, 12: 11.4, 13: 14.7, 14: 18.2, 15: 16.5, 16: 68.2, 17: 44.3, 18: 22.6, 41: 6.1, 42: 7.1, 43: 14.2, 44: 14.9, 45: 14.9, 46: 52.5, 47: 32.9, 48: 31.1 }
const pulpTarget = (n, total) => PULP[n] ?? total * (isMolar(n) ? 0.09 : 0.075)
/** Usual root canals; real teeth vary. Two names for one root share it as a buccal and an oral canal. */
const CANALS = {
  14: { B: ['B'], P: ['P'] }, 15: { B: ['B'], P: ['P'] }, 16: { MB: ['MB1', 'MB2'], DB: ['DB'], P: ['P'] }, 17: { MB: ['MB'], DB: ['DB'], P: ['P'] },
  46: { M: ['MB', 'ML'], D: ['D'] },
}
const canalPlan = (n) => CANALS[{ 18: 17, 54: 17, 55: 17, 47: 46, 48: 46, 84: 46, 85: 46 }[n] ?? n]

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - (h * h * k) / 4 }
const smax = (a, b, k) => -smin(-a, -b, k)

// ---------------------------------------------------------------- distance grid
const hit = { d2: 0, u: 0, v: 0, w: 0 }
/** Closest point of triangle t to (px, py, pz): squared distance and barycentric weights (Ericson). */
function closest(P, F, t, px, py, pz) {
  const a = F[t * 3] * 3, b = F[t * 3 + 1] * 3, c = F[t * 3 + 2] * 3
  const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b] - ax, by = P[b + 1] - ay, bz = P[b + 2] - az, cx = P[c] - ax, cy = P[c + 1] - ay, cz = P[c + 2] - az
  const qx = px - ax, qy = py - ay, qz = pz - az
  const d1 = bx * qx + by * qy + bz * qz, d2 = cx * qx + cy * qy + cz * qz
  let v = 0, w = 0
  if (!(d1 <= 0 && d2 <= 0)) {
    const ex = qx - bx, ey = qy - by, ez = qz - bz, d3 = bx * ex + by * ey + bz * ez, d4 = cx * ex + cy * ey + cz * ez
    if (d3 >= 0 && d4 <= d3) v = 1
    else {
      const vc = d1 * d4 - d3 * d2
      if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3)
      else {
        const gx = qx - cx, gy = qy - cy, gz = qz - cz, d5 = bx * gx + by * gy + bz * gz, d6 = cx * gx + cy * gy + cz * gz
        if (d6 >= 0 && d5 <= d6) w = 1
        else {
          const vb = d5 * d2 - d1 * d6
          if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6)
          else {
            const va = d3 * d6 - d5 * d4
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + (d5 - d6)); v = 1 - w }
            else { const k = 1 / (va + vb + vc); v = vb * k; w = vc * k }
          }
        }
      }
    }
  }
  const x = qx - bx * v - cx * w, y = qy - by * v - cy * w, z = qz - bz * v - cz * w
  hit.d2 = x * x + y * y + z * z; hit.u = 1 - v - w; hit.v = v; hit.w = w
  return hit.d2
}

/** Signed distance to a closed surface (positive inside) with the closest triangle of every node. */
class Grid {
  constructor(P, F) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
    for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]) }
    this.lo = lo.map((x, i) => x - 3 * H - [0.0173, 0.0119, 0.0137][i]) // no node lies on a mesh edge
    this.n = hi.map((x, i) => Math.ceil((x - this.lo[i]) / H) + 4)
    const [nx, ny, nz] = this.n, size = nx * ny * nz, X = this.lo[0], Y = this.lo[1], Z = this.lo[2]
    this.sx = 1; this.sy = nx; this.sz = nx * ny
    this.phi = new Float32Array(size).fill(1e9); this.near = new Int32Array(size).fill(-1)
    const { phi, near } = this, crossings = Array.from({ length: nx * nz }, () => []), count = F.length / 3
    for (let t = 0; t < count; t++) {
      const a = F[t * 3] * 3, b = F[t * 3 + 1] * 3, c = F[t * 3 + 2] * 3
      const from = [0, 1, 2].map((k) => Math.ceil((Math.min(P[a + k], P[b + k], P[c + k]) - this.lo[k]) / H) - 1)
      const to = [0, 1, 2].map((k) => Math.floor((Math.max(P[a + k], P[b + k], P[c + k]) - this.lo[k]) / H) + 1)
      const det = (P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[c] - P[a]) * (P[b + 2] - P[a + 2])
      for (let k = from[2]; k <= to[2]; k++) for (let i = from[0]; i <= to[0]; i++) {
        const x = X + i * H, z = Z + k * H
        const v = ((x - P[a]) * (P[c + 2] - P[a + 2]) - (P[c] - P[a]) * (z - P[a + 2])) / det, w = ((P[b] - P[a]) * (z - P[a + 2]) - (x - P[a]) * (P[b + 2] - P[a + 2])) / det
        if (v >= 0 && w >= 0 && v + w <= 1) crossings[k * nx + i].push(P[a + 1] + v * (P[b + 1] - P[a + 1]) + w * (P[c + 1] - P[a + 1]))
        for (let j = from[1]; j <= to[1]; j++) {
          const id = i + j * nx + k * this.sz, d = closest(P, F, t, x, Y + j * H, z)
          if (d < phi[id]) { phi[id] = d; near[id] = t }
        }
      }
    }
    // Closest triangles spread through the grid in alternating sweeps.
    for (let round = 0; round < 2; round++) for (let s = 0; s < 8; s++) {
      const di = s & 1 ? -1 : 1, dj = s & 2 ? -1 : 1, dk = s & 4 ? -1 : 1
      for (let c = 1, k = dk > 0 ? 1 : nz - 2; c < nz - 1; c++, k += dk) for (let b = 1, j = dj > 0 ? 1 : ny - 2; b < ny - 1; b++, j += dj) for (let a = 1, i = di > 0 ? 1 : nx - 2; a < nx - 1; a++, i += di) {
        const id = i + j * nx + k * this.sz
        for (let q = 0; q < 3; q++) {
          const t = near[id - (q === 0 ? di : q === 1 ? dj * nx : dk * this.sz)]
          if (t < 0 || t === near[id]) continue
          const d = closest(P, F, t, X + i * H, Y + j * H, Z + k * H)
          if (d < phi[id]) { phi[id] = d; near[id] = t }
        }
      }
    }
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const ys = crossings[k * nx + i].sort((a, b) => a - b)
      let c = 0
      for (let j = 0; j < ny; j++) {
        while (c < ys.length && ys[c] < Y + j * H) c++
        const id = i + j * nx + k * this.sz
        phi[id] = Math.sqrt(phi[id]) * (c % 2 ? 1 : -1)
      }
    }
  }
  /** Trilinear sample of a node field. */
  at(field, x, y, z) {
    const [nx, ny, nz] = this.n
    const a = clamp((x - this.lo[0]) / H, 0, nx - 1.001), b = clamp((y - this.lo[1]) / H, 0, ny - 1.001), c = clamp((z - this.lo[2]) / H, 0, nz - 1.001)
    const i = Math.floor(a), j = Math.floor(b), k = Math.floor(c), u = a - i, v = b - j, w = c - k, o = i + j * nx + k * this.sz, { sy, sz } = this
    const p = (f) => field[f] * (1 - u) + field[f + 1] * u
    return (p(o) * (1 - v) + p(o + sy) * v) * (1 - w) + (p(o + sz) * (1 - v) + p(o + sy + sz) * v) * w
  }
  each(fn) {
    const [nx, ny, nz] = this.n
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1, id = 1 + j * nx + k * this.sz; i < nx - 1; i++, id++) fn(id, this.lo[0] + i * H, this.lo[1] + j * H, this.lo[2] + k * H)
  }
}

// ---------------------------------------------------------------- pulp shape
/** Swept canal, narrowing downwards: every level is a rounded slot (centre, half length along dir, radius). */
function canalField(levels, thin = 0.12) {
  const top = levels[0].y, step = levels[0].y - levels[1].y, last = levels.length - 1
  return (x, y, z, s) => {
    const q = clamp((top - y) / step, 0, last), i = Math.min(Math.floor(q), last - 1), t = q - i, a = levels[i], b = levels[i + 1]
    const dx = x - lerp(a.x, b.x, t), dz = z - lerp(a.z, b.z, t), ux = lerp(a.ux, b.ux, t), uz = lerp(a.uz, b.uz, t)
    const along = Math.max(0, Math.abs(dx * ux + dz * uz) - lerp(a.l, b.l, t) * s), across = dz * ux - dx * uz
    const rise = y - (top - q * step)
    return Math.max(lerp(a.r, b.r, t) * s, thin) - Math.sqrt(along * along + across * across + rise * rise)
  }
}
/** Horn: a cone with rounded ends from a (radius ra) to b (radius rb). */
function coneField(a, b, ra, rb) {
  const d = sub(b, a), l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2
  return (x, y, z, s) => {
    const t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2)
    return lerp(ra * s, Math.min(rb * s, rb), t) - Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t)
  }
}

/** Highest crown point towards (sx, sz); a zero ignores that direction. */
function cusp(v, crown, sx, sz) {
  let best = null
  for (const p of v) if (p[1] > crown * 0.6 && (!sx || p[0] * sx > 0.6) && (!sz || p[2] * sz > 0.6) && (!best || p[1] > best[1])) best = p
  return best
}
const table = (rows, y, key) => {
  if (y >= rows[0].y) return rows[0][key]
  let i = 1
  while (i < rows.length - 1 && rows[i].y > y) i++
  const a = rows[i - 1], b = rows[i]
  return lerp(b[key], a[key], clamp((y - b.y) / (a.y - b.y)))
}

/** Outer cross-sections every 0.25 mm, from the crown down. */
function sections(S, crown, root) {
  const rows = []
  for (let y = crown - 0.3; y > -root + 0.05; y -= 0.25) rows.push({ y, loops: loops(S, y).filter((l) => l.area > 0.05).sort((a, b) => b.area - a.area) })
  return rows
}

function singleRooted(n, S, crown, root) {
  const rows = sections(S, crown, root).filter((r) => r.loops.length).map(({ y, loops: [l] }) => ({ y, x: l.centre[0], z: l.centre[2], ax: l.sx, az: l.sz }))
  for (const k of ['x', 'z', 'ax', 'az']) {
    const raw = rows.map((r) => r[k])
    rows.forEach((r, i) => { let s = 0, w = 0; for (let j = -6; j <= 6; j++) { const g = Math.exp(-j * j / 18), q = raw[clamp(i + j, 0, raw.length - 1)]; s += q * g; w += g } r[k] = s / w })
  }
  const p = position(n), incisor = p <= 2, canine = p === 3
  const roof = crown * (incisor ? 0.47 : canine ? 0.3 : 0.24), end = -root + 0.45
  const bucc = canine || incisor ? null : cusp(S.v, crown, 0, 1), oral = bucc && cusp(S.v, crown, 0, -1)
  const levels = []
  for (let y = roof; y > end - 0.05; y -= 0.1) {
    const up = clamp(y / roof), down = clamp(-y / root), ax = table(rows, y, 'ax'), az = table(rows, y, 'az')
    // Chamber: wide and flat like the crown in incisors, round in canines, long towards the cusps in premolars.
    const kx = incisor ? lerp(0.32, 0.37, up) : canine ? lerp(0.3, 0.26, up) : lerp(0.24, 0.24, up)
    const kz = incisor ? 0.3 * (1 - 0.8 * up ** 1.5) : canine ? lerp(0.32, 0.24, up) : lerp(0.36, 0.42, up)
    const apical = 1 - 0.5 * smooth(0, 1, down) - 0.12 * smooth(0.7, 1, down)
    const px = Math.max(0.15, kx * ax * apical), pz = Math.max(0.15, kz * az * apical)
    const r = Math.min(px, pz)
    levels.push({ y, x: table(rows, y, 'x'), z: table(rows, y, 'z'), r, l: Math.max(px, pz) - r, ux: px > pz ? 1 : 0, uz: px > pz ? 0 : 1 })
  }
  const body = canalField(levels), top = levels[0], horns = []
  const horn = (x, z, y, ra, rb) => { const b = [x, y, z]; horns.push({ tip: b, field: coneField([lerp(top.x, x, 0.8), roof - 0.35 * (y - roof) - 0.3, lerp(top.z, z, 0.55)], b, ra, rb) }) }
  const neck = levels.findLast((l) => l.y >= 0)
  if (incisor) {
    const x = (top.l + top.r) * 0.86, mesial = isUpper(n) ? -1 : 1, lift = p === 1 && isUpper(n) ? 0.75 : 0.5
    horn(top.x + mesial * x, top.z, roof + lift, 0.34, 0.13); horn(top.x - mesial * x, top.z, roof + lift * 0.75, 0.34, 0.13)
  } else if (canine) horn(top.x, top.z + 0.1, crown * 0.53, neck.r * 1.05, 0.2)
  else { horn(top.x, lerp(top.z, bucc[2], 0.52), crown * 0.55, neck.r * 1.1, 0.2); horn(top.x, lerp(top.z, oral[2], 0.45), crown * 0.36, neck.r * 0.95, 0.2) }
  const field = (x, y, z, s) => { let g = body(x, y, z, s); for (const h of horns) g = smax(g, h.field(x, y, z, s), 0.7); return g }
  const low = levels.filter((l) => l.y <= roof * 0.5)
  return { field, horns, canals: [{ name: '', levels: low }] }
}

function multiRooted(n, S, grid, crown, root, mesial) {
  const plan = canalPlan(n), names = Object.keys(plan), below = sections(S, crown, root).filter((r) => r.y < 0)
  // Roots part one after another: they are followed down from the first level that shows all of them.
  const parts = (r) => r.loops.filter((l) => l.area > 0.5), split = below.find((r) => parts(r).length > 1), apart = below.find((r) => parts(r).length >= names.length)
  if (!apart) throw new Error(`tooth ${n}: no furcation`)
  const roots = parts(apart).map((l) => ({ rows: [{ y: apart.y, ...l }] }))
  for (const r of below) if (r.y < apart.y) {
    const free = [...r.loops]
    for (const k of roots) {
      const last = k.rows.at(-1), best = free.map((l) => [l, len(sub(l.centre, last.centre))]).sort((a, b) => a[1] - b[1])[0]
      if (!best || best[1] > 0.9 || last.y - r.y > 0.6) continue
      k.rows.push({ y: r.y, ...best[0] }); free.splice(free.indexOf(best[0]), 1)
    }
  }
  const side = (k) => k.rows[Math.min(6, k.rows.length - 1)].centre
  if (plan.P) {
    const sorted = [...roots].sort((a, b) => side(a)[2] - side(b)[2])
    sorted[0].name = 'P'
    for (const k of sorted.slice(1)) k.name = plan.B ? 'B' : 'D'.concat('B')
    if (plan.MB) sorted.slice(1).sort((a, b) => side(b)[0] * mesial - side(a)[0] * mesial)[0].name = 'MB'
  } else [...roots].sort((a, b) => side(b)[0] * mesial - side(a)[0] * mesial).forEach((k, i) => { k.name = i === 0 ? 'M' : 'D' })
  if (roots.length !== names.length || names.some((k) => !roots.find((r) => r.name === k))) throw new Error(`tooth ${n}: roots ${roots.map((r) => r.name)}`)

  // Chamber: the neck outline shrunk inwards, between the floor and the ceiling.
  const flat = (x, z) => grid.at(grid.phi, x, 0.3, z), molar = isMolar(n)
  let inner = 0, cx = 0, cz = 0, weight = 0
  for (let x = -6; x <= 6; x += 0.1) for (let z = -6; z <= 6; z += 0.1) inner = Math.max(inner, flat(x, z))
  const q0 = inner * (molar ? 0.5 : 0.44)
  for (let x = -6; x <= 6; x += 0.1) for (let z = -6; z <= 6; z += 0.1) { const k = clamp(flat(x, z) - (inner - q0), 0, 0.3); cx += x * k; cz += z * k; weight += k }
  cx /= weight; cz /= weight
  const k = crown / (molar ? 7.5 : 8.5), ceiling = (molar ? 1.2 : 1.5) * k, floor = molar ? Math.min(split.y + 3, -0.45) : split.y + 2.2
  const chamber = (x, y, z, s) => smin(flat(x, z) - (inner - q0 * s), smin(ceiling - y, y - floor, 0.7), 0.9)
  const reach = (dx, dz, inset) => { let t = 0; while (t < 6 && flat(cx + dx * t, cz + dz * t) > inner - q0 + inset) t += 0.05; return t }

  const horns = []
  const heights = molar ? { MB: 2.75, DB: 2.35, MO: 2.45, DO: 2 } : { B: 3.3, O: 2.5 }
  for (const [name, y] of Object.entries(heights)) {
    const sx = molar ? (name[0] === 'M' ? mesial : -mesial) : 0, sz = name.endsWith('B') ? 1 : -1, c = cusp(S.v, crown, sx, sz)
    if (!c) throw new Error(`tooth ${n}: no cusp ${name}`)
    const dx = molar ? c[0] - cx : 0, dz = c[2] - cz, l = Math.hypot(dx, dz), t = Math.min(l * 0.68, reach(dx / l, dz / l, 0.35)), at = (f) => [cx + (dx / l) * t * f, 0, cz + (dz / l) * t * f]
    const a = at(0.72), b = at(1.04)
    a[1] = ceiling - 0.75; b[1] = y * k * (n > 50 ? 1.1 : 1)
    horns.push({ tip: b, field: coneField(a, b, molar ? 0.85 : 0.7, 0.17) })
  }

  const canals = []
  for (const r of roots) {
    const list = plan[r.name], tipY = r.rows.at(-1).y - 0.1
    for (const [i, name] of list.entries()) {
      const two = list.length > 1, sign = i === 0 ? 1 : -1
      // Direction of the longer root axis, buccal side first.
      const node = (c) => { const f = c.dir[1] < 0 ? -1 : 1; return { ...c, ux: c.dir[0] * f, uz: c.dir[1] * f } }
      const along = r.rows.map(node), off = (c) => (two ? sign * 0.42 * c.a * smooth(tipY - 0.5, tipY + 4, c.y) : 0)
      const first = along.find((c) => c.y < split.y - 1) ?? along.at(-1), dx = first.centre[0] + first.ux * off(first) - cx, dz = first.centre[2] + first.uz * off(first) - cz, l = Math.hypot(dx, dz)
      const t = Math.min(l * 0.9, reach(dx / l, dz / l, 0.45)), orifice = [cx + (dx / l) * t, floor - 0.1, cz + (dz / l) * t]
      const pts = [[orifice[0], ceiling * 0.4, orifice[2]], orifice]
      let y = first.y
      for (const c of along) if (c.y <= y + 1e-6 && c.y > tipY + 0.7) { pts.push([c.centre[0] + c.ux * off(c), c.y, c.centre[2] + c.uz * off(c)]); y = c.y - 1.4 }
      const tip = along.at(-1); pts.push([tip.centre[0], tipY + 0.42, tip.centre[2]])
      const path = new Curve(pts), dense = Array.from({ length: 400 }, (_, j) => path.at((path.length * j) / 399)), levels = []
      for (let yy = dense[0][1]; yy >= dense.at(-1)[1] - 0.05; yy -= 0.1) {
        let j = 1
        while (j < 399 && dense[j][1] > yy) j++
        const a = dense[j - 1], b = dense[j], u = clamp((a[1] - yy) / (a[1] - b[1] || 1)), c = along.find((o) => o.y <= yy) ?? tip, depth = clamp((floor - yy) / (floor - tipY))
        const size = Math.min(c.b, first.b * 1.05), rad = Math.max(0.13, size * (two ? 0.2 : 0.25) * (1 - 0.55 * depth)), slot = two ? 0 : Math.max(0, 0.36 * (Math.min(c.a, first.a) - size)) * (1 - depth) * smooth(floor + 0.5, floor - 1.5, yy)
        levels.push({ y: yy, x: lerp(a[0], b[0], u), z: lerp(a[2], b[2], u), r: rad, l: slot, ux: c.ux, uz: c.uz })
      }
      canals.push({ name, root: r.name, levels, field: canalField(levels) })
    }
  }
  // A sheet of no visible thickness joins two canals of one root and keeps the pulp free of closed handles.
  const webs = roots.filter((r) => plan[r.name].length > 1).map((r) => {
    const [a, b] = canals.filter((c) => c.root === r.name).map((c) => c.levels), m = Math.min(a.length, b.length)
    return canalField(Array.from({ length: m }, (_, i) => { const p = a[i], q = b[i], dx = p.x - q.x, dz = p.z - q.z, l = Math.hypot(dx, dz) || 1; return { y: p.y, x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, r: 0.04, l: l / 2, ux: dx / l, uz: dz / l } }), 0.04)
  })
  const field = (x, y, z, s) => {
    let g = chamber(x, y, z, s)
    for (const h of horns) g = smax(g, h.field(x, y, z, s), 0.6)
    let c = -9
    for (const o of canals) c = Math.max(c, o.field(x, y, z, s))
    for (const w of webs) c = smax(c, w(x, y, z, 1), 0.2)
    return smax(g, c, 0.55)
  }
  return { field, horns, canals, split: split.y, floor, ceiling }
}

// ---------------------------------------------------------------- columns
/** Potential between the outer surface (0) and the pulp (1). */
function potential(grid, g) {
  const { phi, sy, sz } = grid, u = new Float32Array(phi.length), free = []
  grid.each((id) => {
    if (phi[id] <= 0) return
    if (g[id] > -0.1) u[id] = 1
    else { u[id] = phi[id] / (phi[id] - g[id]); free.push(id) }
  })
  const list = Int32Array.from(free)
  for (let it = 0; it < 160; it++) for (let c = 0; c < list.length; c++) {
    const i = it & 1 ? list[list.length - 1 - c] : list[c]
    u[i] += 1.86 * ((u[i - 1] + u[i + 1] + u[i - sy] + u[i + sy] + u[i - sz] + u[i + sz]) / 6 - u[i])
  }
  const grad = [1, sy, sz].map((s) => { const d = new Float32Array(u.length); for (let i = sz; i < u.length - sz; i++) d[i] = u[i + s] - u[i - s]; return d })
  return { u, grad }
}

/** Control points whose refined surface passes through the given vertices. */
function interpolating(target, nb) {
  let c = target
  for (let it = 0; it < 12; it++) c = c.map((_, i) => {
    const n = nb[i].length, beta = n === 3 ? 3 / 16 : (5 / 8 - (3 / 8 + Math.cos((2 * Math.PI) / n) / 4) ** 2) / n
    const s = nb[i].reduce((a, j) => add(a, c[j]), [0, 0, 0])
    return mul(sub(target[i], mul(s, beta)), 1 / (1 - n * beta))
  })
  return c
}
const unflat = (a) => Array.from({ length: a.length / 3 }, (_, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]])

/**
 * tooth: { n, v, f, nb, crown, root, mesial, rise }. Returns the control points of the junction and of the pulp
 * wall, heights above the neck line, layer volumes, named canals (x, y, z, radius), the tips of the pulp horns and
 * the level of the chamber floor (molars).
 */
export function interior({ n, v, f, nb, crown, root, mesial, rise }) {
  const st = stencil(f.flat(), v.length), fine = (a) => subdivide(Float32Array.from(a.flat()), 3, st)
  const P = fine(v), S = { v: unflat(P), f: unflat(st.index) }, grid = new Grid(P, st.index), normal = vertexNormals(S)

  // Neck line: lowest on the cheek and tongue sides, highest between the teeth.
  const neck = S.v.filter((p) => Math.abs(p[1]) < 1.6), half = (k) => (Math.max(...neck.map((p) => p[k])) - Math.min(...neck.map((p) => p[k]))) / 2, ratio = (half(0) / half(2)) ** 2
  const height = ([x, y, z]) => y - (rise * x * x) / (x * x + z * z * ratio + 1e-6)

  // Enamel is thickest over the cusps and thinner in the grooves; cementum thickens towards the apex.
  const around = S.v.map(() => new Set())
  for (const [a, b, c] of S.f) { around[a].add(b).add(c); around[b].add(a).add(c); around[c].add(a).add(b) }
  const ring = around.map((s) => [...s]), hollow = smoothScalar((() => {
    let soft = S.v
    for (let i = 0; i < 14; i++) soft = soft.map((_, j) => mul(ring[j].reduce((s, m) => add(s, soft[m]), [0, 0, 0]), 1 / ring[j].length))
    return S.v.map((p, i) => { const d = sub(soft[i], p), m = normal[i]; return d[0] * m[0] + d[1] * m[1] + d[2] * m[2] })
  })(), ring, 2)
  const [wall, cap] = enamelOf(n)
  const thickness = S.v.map((p, i) => {
    const c = height(p)
    if (c <= 0) return 0.05 + 0.14 * clamp(-p[1] / root)
    const e = wall * Math.sin((Math.min(1, c / (0.62 * crown)) * Math.PI) / 2) ** 0.85 + (cap - wall) * smooth(0.62, 0.95, c / crown)
    return 0.05 + e * (1 - 0.5 * smooth(0.05, 0.42, hollow[i]))
  })
  let under = new Float32Array(grid.phi.length)
  grid.each((id, x, y, z) => {
    const t = grid.near[id]
    if (t < 0) { under[id] = -1; return }
    closest(P, st.index, t, x, y, z)
    under[id] = grid.phi[id] - (thickness[st.index[t * 3]] * hit.u + thickness[st.index[t * 3 + 1]] * hit.v + thickness[st.index[t * 3 + 2]] * hit.w)
  })
  for (const s of [grid.sx, grid.sy, grid.sz]) { const o = under; under = o.slice(); for (let i = s; i < o.length - s; i++) under[i] = 0.5 * o[i] + 0.25 * (o[i - s] + o[i + s]) }

  const total = volume(S), shape = isMolar(n) || canalPlan(n) ? multiRooted(n, S, grid, crown, root, mesial) : singleRooted(n, S, crown, root)
  const nodes = []
  grid.each((id, x, y, z) => { if (grid.phi[id] > 0.2 && shape.field(x, y, z, 1.6) > -0.6) nodes.push([x, y, z]) })
  let lo = 0.4, hi = 1.6
  for (let i = 0; i < 9; i++) { const s = (lo + hi) / 2; if (nodes.reduce((a, p) => a + clamp(0.5 + shape.field(...p, s) / H), 0) * H ** 3 < pulpTarget(n, total)) lo = s; else hi = s }
  const size = (lo + hi) / 2, inside = (x, y, z) => shape.field(x, y, z, size)
  const g = new Float32Array(grid.phi.length).fill(-9)
  grid.each((id, x, y, z) => { if (grid.phi[id] > 0) g[id] = inside(x, y, z) })
  const { u, grad } = potential(grid, g)

  const slope = (p) => norm(grad.map((d) => grid.at(d, p[0], p[1], p[2])))
  const onPulp = (p) => {
    let q = p
    for (let i = 0; i < 6; i++) {
      const e = 0.01, w = inside(...q), d = [0, 1, 2].map((k) => { const a = [...q]; a[k] += e; return (inside(...a) - w) / e }), l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2
      if (Math.abs(w) < 1e-3 || l2 < 1e-6) break
      q = add(q, mul(d, clamp(-w / l2, -0.3, 0.3)))
    }
    return q
  }
  let lost = 0
  const dej = [], ends = []
  for (let i = 0; i < v.length; i++) {
    const start = S.v[i], inward = mul(normal[i], -1), e = thickness[i]
    let p = start, before = -e, crossing = null
    for (let k = 0; k < 400; k++) {
      let dir = inward
      if (k > 1) { const a = slope(p); dir = slope(add(p, mul(a, 0.04))); if (k < 5) dir = norm(add(mul(dir, k / 5), mul(inward, 1 - k / 5))) }
      const next = add(p, mul(dir, 0.08))
      if (!crossing) { const now = grid.at(under, ...next); if (now > 0 && k * 0.08 > 0.3 * e) crossing = add(p, mul(sub(next, p), clamp(-before / (now - before)))); before = now }
      p = next
      if (inside(...p) > -0.08) break
      if (grid.at(u, ...p) > 0.985) break
      if (k === 399) lost++
    }
    const near = add(start, mul(inward, e)), w = smooth(0.3, 0.6, e)
    dej.push(crossing && w > 0 ? add(mul(near, 1 - w), mul(crossing, w)) : near)
    ends.push(onPulp(p))
  }
  // Evens out the pulp vertices without leaving its surface.
  let wallPoints = ends
  for (let it = 0; it < 3; it++) wallPoints = wallPoints.map((p, i) => onPulp(add(mul(p, 0.6), mul(nb[i].reduce((s, j) => add(s, wallPoints[j]), [0, 0, 0]), 0.4 / nb[i].length))))
  // The junction is a smooth sheet in the crown; near the neck line it keeps its exact depth.
  const above = v.map((_, i) => height(S.v[i])), free = above.map((c) => 0.5 * smooth(0.6, 2, c))
  let sheet = dej
  for (let it = 0; it < 2; it++) sheet = sheet.map((p, i) => (free[i] ? add(mul(p, 1 - free[i]), mul(nb[i].reduce((s, j) => add(s, sheet[j]), [0, 0, 0]), free[i] / nb[i].length)) : p))

  const dentin = interpolating(sheet, nb), pulp = interpolating(wallPoints, nb)
  const D = unflat(fine(dentin)), W = unflat(fine(pulp)), high = S.v.map(height), share = { enamel: 0, cementum: 0, dentin: 0, pulp: volume({ v: W, f: S.f }) }
  for (const face of S.f) {
    const cone = (a) => volume({ v: a, f: [face] })
    share[high[face[0]] + high[face[1]] + high[face[2]] > 0 ? 'enamel' : 'cementum'] += cone(S.v) - cone(D)
    share.dentin += cone(D) - cone(W)
  }
  const canals = shape.canals.map(({ name, levels }) => ({ name, path: levels.filter((_, i) => i % 8 === 0 || i === levels.length - 1).map((l) => [l.x, l.y, l.z, Math.max(l.r * size, 0.12)]) }))
  return { above, dentin, pulp, share, canals, floor: isMolar(n) ? shape.floor : undefined, horns: shape.horns.map((h) => h.tip), report: { size, lost, split: shape.split, target: pulpTarget(n, total) } }
}

if (!isMainThread) parentPort.postMessage(interior(workerData))
