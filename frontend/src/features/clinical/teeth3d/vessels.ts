// Vessels and nerve of the pulp. An illustration: they follow the real canals of the model, their number is reduced.
import * as THREE from 'three'
import type { ToothModel, Vec3 } from './asset'
import type { VesselKind } from './materials'

const KINDS: readonly VesselKind[] = ['artery', 'vein', 'nerve']
const SIDES = 7
/** How far the bundle continues below the apex, mm. */
const TAIL = 5

export interface Vessels { geometry: Record<VesselKind, THREE.BufferGeometry>; length: number }

export function buildVessels(model: ToothModel): Vessels {
  const out = Object.fromEntries(KINDS.map((k) => [k, { position: [] as number[], normal: [] as number[], along: [] as number[], index: [] as number[] }])) as Record<VesselKind, { position: number[]; normal: number[]; along: number[]; index: number[] }>
  let longest = 0
  const tube = (kind: VesselKind, points: THREE.Vector3[], radius: (k: number) => number, start: number) => {
    const o = out[kind], curve = new THREE.CatmullRomCurve3(points, false, 'centripetal'), length = curve.getLength(), steps = Math.max(6, Math.round(length * 3.2))
    const frames = curve.computeFrenetFrames(steps, false), first = o.position.length / 3
    for (let i = 0; i <= steps; i++) {
      const c = curve.getPointAt(i / steps), n = frames.normals[i]!, b = frames.binormals[i]!, r = radius(i / steps)
      for (let s = 0; s < SIDES; s++) {
        const a = (s / SIDES) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), nx = n.x * x + b.x * y, ny = n.y * x + b.y * y, nz = n.z * x + b.z * y
        o.position.push(c.x + nx * r, c.y + ny * r, c.z + nz * r); o.normal.push(nx, ny, nz); o.along.push(start + (length * i) / steps)
        if (i < steps) { const p = first + i * SIDES + s, q = first + i * SIDES + ((s + 1) % SIDES); o.index.push(p, q, p + SIDES, q, q + SIDES, p + SIDES) }
      }
    }
    longest = Math.max(longest, start + length)
    return { curve, length }
  }
  const horns: Vec3[] = model.horns.length ? model.horns : [[0, model.crown * 0.45, 0]]
  const tops = model.canals.map((c) => c.path[0]!)
  const owner = horns.map((h) => tops.reduce((best, t, i) => (Math.hypot(t[0] - h[0], t[2] - h[2]) < Math.hypot(tops[best]![0] - h[0], tops[best]![2] - h[2]) ? i : best), 0))
  const chamber = new THREE.Vector3(...([0, 1, 2].map((c) => horns.reduce((s, h) => s + h[c]!, 0) / horns.length) as Vec3))

  model.canals.forEach((canal, ci) => {
    const path = [...canal.path].reverse(), apex = path[0]!, next = path[1] ?? apex, down = new THREE.Vector3(apex[0] - next[0], apex[1] - next[1] - 0.4, apex[2] - next[2]).normalize()
    KINDS.forEach((kind, ki) => {
      const thick = kind === 'nerve' ? 0.15 : 0.13, points: THREE.Vector3[] = []
      const around = (x: number, y: number, z: number, r: number, turn: number) => { const a = (ki * Math.PI * 2) / 3 + turn; return new THREE.Vector3(x + Math.cos(a) * r, y, z + Math.sin(a) * r) }
      for (let k = 3; k > 0; k--) points.push(around(apex[0] + (down.x * TAIL * k) / 3, apex[1] + (down.y * TAIL * k) / 3, apex[2] + (down.z * TAIL * k) / 3, 0.16 + 0.17 * k, -k * 0.5))
      path.forEach((p, i) => points.push(around(p[0], p[1], p[2], Math.max(0.09, p[3] * 0.42), i * 0.32)))
      const trunk = tube(kind, points, (k) => thick * (0.75 + 0.35 * k), 0), top = points[points.length - 1]!
      const mine = horns.filter((_, i) => owner[i] === ci), targets = mine.length ? mine : [[top.x * 0.6 + chamber.x * 0.4, chamber.y, top.z * 0.6 + chamber.z * 0.4] as Vec3]
      for (const [hi, h] of targets.entries()) {
        const end = new THREE.Vector3(h[0], h[1], h[2]).lerp(top, 0.1), turn = hi * 2.1 + path.length * 0.32
        const mid = (k: number, r: number) => { const p = top.clone().lerp(end, k); return around(p.x, p.y, p.z, r, turn + k * 2.2) }
        const branch = tube(kind, [top, mid(0.35, 0.24), mid(0.7, 0.14), end], (k) => thick * (1.05 - 0.72 * k), trunk.length)
        for (let c = 0; c < 4; c++) { // capillaries spread towards the dentin
          const at = 0.25 + c * 0.17, from = branch.curve.getPointAt(at), a = c * 2.4 + ki * 2.1 + hi, reach = 0.42 - c * 0.06
          tube(kind, [from, new THREE.Vector3(from.x + Math.cos(a) * reach * 0.5, from.y + 0.3, from.z + Math.sin(a) * reach * 0.5), new THREE.Vector3(from.x + Math.cos(a + 0.4) * reach, from.y + 0.75, from.z + Math.sin(a + 0.4) * reach)], (k) => 0.055 * (1 - 0.6 * k), trunk.length + branch.length * at)
        }
      }
    })
  })
  const geometry = Object.fromEntries(KINDS.map((k) => {
    const g = new THREE.BufferGeometry(), o = out[k]
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.normal, 3)); g.setAttribute('aAlong', new THREE.Float32BufferAttribute(o.along, 1)); g.setIndex(o.index)
    return [k, g]
  })) as Record<VesselKind, THREE.BufferGeometry>
  return { geometry, length: longest }
}
