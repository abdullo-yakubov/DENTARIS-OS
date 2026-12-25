// The tooth in focus: a stack of real layers that opens like a book, then turns to glass around a living pulp.
import * as THREE from 'three'
import type { ToothModel, Vec3 } from './asset'
import { cutOf, isLeft, isPosterior, isUpper, measureCut, place, type CutMeasures } from './anatomy'
import { faceSkin, glassSkin, innerSkin, pulpSkin, toothSkin, vesselSkin, type Skin } from './materials'
import { cutField, FACE_STRIDE, fill, halves, nearest, normals, part, rim, split, STRIDE, type Cut, type CutAxis, type Face, type Halves, type Surface } from './section'
import { buildVessels } from './vessels'

/** Stops of the opening slider. */
export const STOPS = { whole: 0, enamel: 0.34, dentin: 0.67, pulp: 1 } as const
export type Stop = keyof typeof STOPS
export const stopAt = (open: number): Stop => (open < 0.17 ? 'whole' : open < 0.5 ? 'enamel' : open < 0.84 ? 'dentin' : 'pulp')

const ramp = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
const SWING = (152 * Math.PI) / 180

export function surfaceOf(model: ToothModel, position: Float32Array, posterior: boolean): Surface {
  const count = position.length / 3, data = new Float32Array(count * STRIDE), n = normals(position, model.index)
  for (let i = 0; i < count; i++) {
    const p = i * 3, o = i * STRIDE
    data.set(position.subarray(p, p + 3), o); data.set(n.subarray(p, p + 3), o + 3); data.set(model.shade.subarray(i * 4, i * 4 + 4), o + 6)
    data.set(place(model, model.outer[p]!, model.outer[p + 1]!, model.outer[p + 2]!), o + 10); data[o + 13] = posterior ? 1 : 0
  }
  return { data, index: model.index }
}
export function surfaceGeometry(buffer: THREE.InterleavedBuffer, index: Uint32Array, sphere: THREE.Sphere): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  for (const [name, size, offset] of [['position', 3, 0], ['normal', 3, 3], ['aShade', 4, 6], ['aPlace', 4, 10]] as const) g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, offset))
  g.setIndex(new THREE.BufferAttribute(index, 1)); g.boundingSphere = sphere
  return g
}

export interface Probe { layer: 'enamel' | 'dentin' | 'cementum'; depth: number; left: number; progress: number }

export class Hero {
  /** Placed by the stage; children are in the frame of the tooth. */
  readonly group = new THREE.Group()
  readonly crown: Skin<THREE.MeshPhysicalMaterial> = toothSkin()
  readonly shell: Skin<THREE.ShaderMaterial> = glassSkin('#8fd8ff', { surface: true, rim: 0.7, fill: 0.03, power: 2.2 })
  /** What the opening looks like from outside. */
  yaw = 0; spread = 0; lifted = 0
  /** Unit vector to the hinge, in the frame of the tooth. */
  readonly hinge = new THREE.Vector3()
  measures!: CutMeasures
  axis: CutAxis = 'along'
  shift = 0
  readonly upper: boolean
  readonly mirror: 1 | -1
  readonly model: ToothModel

  private readonly front = new THREE.Group()
  private readonly back = new THREE.Group()
  private readonly frontCap = new THREE.Group()
  private readonly backCap = new THREE.Group()
  private readonly root = toothSkin()
  private readonly enamelBack = innerSkin('enamelBack')
  private readonly dentin = innerSkin('dentin')
  private readonly cavity = innerSkin('cavity')
  private readonly ledge = innerSkin('enamelBack')
  private readonly enamelFace = faceSkin('enamel')
  private readonly coreFace = faceSkin('core')
  private readonly pulp = pulpSkin()
  private readonly core = glassSkin('#ffc27a', { rim: 0.3, fill: 0.012, power: 2.6 })
  private readonly blood = { artery: vesselSkin('artery'), vein: vesselSkin('vein'), nerve: vesselSkin('nerve') }
  private readonly pieces: { halves: Halves; buffer: THREE.InterleavedBuffer; front: THREE.BufferGeometry; back: THREE.BufferGeometry; field: Float32Array }[] = []
  private readonly faces: { face: Face; buffer: THREE.InterleavedBuffer; geometry: THREE.BufferGeometry }[] = []
  private readonly faceMeshes: THREE.Mesh[] = []
  private readonly glass: THREE.Mesh[] = []
  private readonly solid: THREE.Mesh[] = []
  private readonly bundle = new THREE.Group()
  private readonly trash: { dispose: () => void }[] = []
  private readonly fields: [Float32Array, Float32Array, Float32Array]
  private readonly neck: Float32Array
  private readonly reach: number
  private cut!: Cut
  private turn = 1
  private length: number

  constructor(model: ToothModel, fdi: number) {
    this.model = model; this.upper = isUpper(fdi); this.mirror = isLeft(fdi) ? -1 : 1
    const count = model.outer.length / 3, posterior = isPosterior(fdi)
    this.neck = Float32Array.from({ length: count }, (_, i) => (model.shade[i * 4 + 3]! - 0.5) * 4)
    this.fields = [new Float32Array(count), new Float32Array(count), new Float32Array(count)]
    const sphere = new THREE.Sphere(new THREE.Vector3(0, (model.crown - model.root) / 2, 0), (model.crown + model.root) * 0.75)
    const outer = surfaceOf(model, model.outer, posterior), dentin = surfaceOf(model, model.dentin, posterior), pulp = surfaceOf(model, model.pulp, posterior), below = this.neck.map((h) => -h)
    const crownOuter = part(outer, this.neck), rootOuter = part(outer, below), crownDentin = part(dentin, this.neck), ledge = rim(outer, dentin, this.neck)

    this.group.scale.x = this.mirror
    this.front.add(this.frontCap); this.back.add(this.backCap); this.group.add(this.front, this.back)
    const add = (surface: Surface, uses: [THREE.Material, 'cap' | 'core'][]) => {
      const h = halves(surface), buffer = new THREE.InterleavedBuffer(h.data, STRIDE).setUsage(THREE.DynamicDrawUsage), front = surfaceGeometry(buffer, h.front, sphere), back = surfaceGeometry(buffer, h.back, sphere)
      this.pieces.push({ halves: h, buffer, front, back, field: new Float32Array(h.base) }); this.trash.push(front, back)
      for (const [m, where] of uses) {
        const f = new THREE.Mesh(front, m), b = new THREE.Mesh(back, m)
        ;(where === 'cap' ? this.frontCap : this.front).add(f); (where === 'cap' ? this.backCap : this.back).add(b); this.solid.push(f, b)
      }
    }
    this.ledge.side = THREE.DoubleSide
    add(crownOuter, [[this.crown, 'cap']]); add(rootOuter, [[this.root, 'core']])
    add(crownDentin, [[this.enamelBack, 'cap'], [this.dentin, 'core']]); add(ledge, [[this.ledge, 'cap']]); add(pulp, [[this.cavity, 'core']])

    for (const [m, where] of [[this.enamelFace, 'cap'], [this.coreFace, 'core']] as const) {
      const face: Face = { data: new Float32Array(90000 * FACE_STRIDE), used: 0 }, buffer = new THREE.InterleavedBuffer(face.data, FACE_STRIDE).setUsage(THREE.DynamicDrawUsage), geometry = new THREE.BufferGeometry()
      for (const [name, size, offset] of [['position', 3, 0], ['normal', 3, 3], ['aDepth', 1, 6], ['aNeck', 1, 7], ['aColumn', 3, 8]] as const) geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, offset))
      geometry.boundingSphere = sphere; this.faces.push({ face, buffer, geometry }); this.trash.push(geometry)
      const f = new THREE.Mesh(geometry, m), b = new THREE.Mesh(geometry, m)
      f.name = b.name = where
      ;(where === 'cap' ? this.frontCap : this.front).add(f); (where === 'cap' ? this.backCap : this.back).add(b); this.faceMeshes.push(f, b)
    }

    const whole = (s: Surface, m: THREE.Material) => { const g = surfaceGeometry(new THREE.InterleavedBuffer(s.data, STRIDE), model.index, sphere); this.trash.push(g); return new THREE.Mesh(g, m) }
    const organ = whole(pulp, this.pulp)
    organ.renderOrder = 2; organ.scale.setScalar(0.985)
    this.glass.push(whole(dentin, this.core), whole(outer, this.shell))
    this.glass.forEach((g, i) => { g.renderOrder = 3 + i })
    const vessels = buildVessels(model)
    this.length = vessels.length
    for (const kind of ['artery', 'vein', 'nerve'] as const) { this.bundle.add(new THREE.Mesh(vessels.geometry[kind], this.blood[kind])); this.trash.push(vessels.geometry[kind]) }
    this.group.add(organ, this.bundle, ...this.glass)
    this.trash.push(this.crown, this.shell, this.root, this.enamelBack, this.dentin, this.cavity, this.ledge, this.enamelFace, this.coreFace, this.pulp, this.core, ...Object.values(this.blood))
    for (const m of [this.crown, this.root, this.enamelBack, this.dentin, this.cavity, this.ledge, this.enamelFace, this.coreFace]) (m.u.uDissolve!.value as THREE.Vector4).set(0, -model.root, model.crown + model.root, 0)
    ;(this.shell.u.uReveal!.value as THREE.Vector4).set(0, -model.root, model.crown + model.root, 0); (this.core.u.uReveal!.value as THREE.Vector4).set(0, -model.root, model.crown + model.root, 0)
    this.crown.u.uNear!.value = this.crown.u.uGum!.value = this.root.u.uNear!.value = this.root.u.uGum!.value = 0
    this.crown.u.uDetail!.value = this.root.u.uDetail!.value = 1
    this.reach = Math.max(model.box[1] - model.box[0], model.box[3] - model.box[2]) / 2
  }

  /** Moves the cut; every number shown on it is measured again. */
  setCut(axis: CutAxis, shift: number) {
    this.axis = axis; this.shift = shift
    const { model } = this, cut = (this.cut = cutOf(model, axis))
    for (const p of this.pieces) {
      cutField(p.halves.source.data, STRIDE, cut, shift, p.field); split(p.halves, p.field)
      p.front.setDrawRange(0, p.halves.fronts); p.back.setDrawRange(0, p.halves.backs)
      p.front.index!.needsUpdate = p.back.index!.needsUpdate = p.buffer.needsUpdate = true
    }
    ;[model.outer, model.dentin, model.pulp].forEach((s, i) => cutField(s, 3, cut, shift, this.fields[i]!))
    fill(model, this.neck, this.fields, cut, this.faces[0]!.face, this.faces[1]!.face)
    for (const f of this.faces) { f.geometry.setDrawRange(0, f.face.used); f.buffer.clearUpdateRanges(); f.buffer.addUpdateRange(0, f.face.used * FACE_STRIDE); f.buffer.needsUpdate = true }
    this.measures = measureCut(model, cut, shift)

    // the hinge is always on the right of the screen, whatever way the tooth is mirrored or turned
    const flip = this.upper ? -1 : 1, towards = cut.side * this.mirror, sign = cut.normal === 2 ? this.mirror * flip : -towards * flip
    this.yaw = cut.normal === 2 ? 0 : (-towards * Math.PI) / 2
    this.hinge.set(cut.normal === 2 ? sign : 0, 0, cut.normal === 2 ? 0 : sign)
    this.turn = cut.normal === 2 ? sign * cut.side : -sign * cut.side
  }

  /** open: 0 whole, 1 only the pulp is solid; time in seconds drives blood and light. */
  pose(open: number, time: number, alive: boolean) {
    const swing = ramp(0.02, 0.33, open) * (1 - ramp(0.7, 0.9, open)), lift = ramp(0.38, 0.64, open) * (1 - ramp(0.7, 0.88, open)), melt = ramp(0.76, 1, open)
    this.spread = swing; this.lifted = lift * this.model.crown * 0.62
    const at = this.hinge.clone().multiplyScalar(this.reach + 0.6), angle = this.turn * SWING * swing
    this.front.rotation.y = angle; this.front.position.copy(at).sub(at.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle))
    this.frontCap.position.y = this.backCap.position.y = this.lifted

    const enamelStep = ramp(0.2, 0.33, open) * (1 - ramp(0.38, 0.55, open)), dentinStep = ramp(0.5, 0.64, open) * (1 - ramp(0.72, 0.8, open))
    for (const m of [this.crown, this.root, this.enamelBack, this.dentin, this.cavity, this.ledge, this.enamelFace, this.coreFace]) (m.u.uDissolve!.value as THREE.Vector4).x = melt
    this.enamelFace.u.uGlow!.value = enamelStep; this.enamelFace.u.uDim!.value = dentinStep * 0.55
    this.coreFace.u.uGlow!.value = dentinStep; this.coreFace.u.uDim!.value = enamelStep * 0.4
    this.dentin.u.uGlow!.value = dentinStep * 0.5
    this.solid.forEach((m) => { m.visible = melt < 0.999 }); this.faceMeshes.forEach((m) => { m.visible = swing > 0.0005 && melt < 0.999 })
    for (const g of [this.shell, this.core]) { (g.u.uReveal!.value as THREE.Vector4).x = melt; g.u.uTime!.value = time }
    this.glass.forEach((m) => { m.visible = melt > 0 })

    const beat = (time * 66) / 60 % 1, pressure = alive ? Math.exp(-((beat - 0.12) ** 2) / 0.006) + 0.45 * Math.exp(-((beat - 0.36) ** 2) / 0.01) : 0
    const p = this.pulp.u
    p.uTime!.value = time; p.uBeat!.value = pressure * (0.4 + 0.6 * melt); p.uLit!.value = 0.35 * swing + melt; p.uClear!.value = melt * 0.85
    this.bundle.visible = melt > 0.02
    for (const m of Object.values(this.blood)) { m.u.uTime!.value = time; m.u.uLit!.value = melt; m.u.uGrow!.value = melt * (this.length + 0.5) }
    for (const m of [this.enamelFace, this.coreFace]) m.u.uTime!.value = time
  }

  /** World position of a point of the back half; enamel points move with the lifted cap. */
  point(p: Vec3, cap: boolean, out: THREE.Vector3) { return this.group.localToWorld(out.set(p[0], p[1] + (cap ? this.lifted : 0), p[2])) }

  /** Reads the tissue and the distances under the pointer on the cut. */
  probe(ray: THREE.Raycaster): Probe | null {
    const hit = ray.intersectObjects(this.faceMeshes.filter((m) => m.visible), false)[0], first = hit && ray.intersectObjects(this.solid.filter((m) => m.visible), false)[0]
    if (!hit?.face || !hit.barycoord || (first && first.distance < hit.distance - 0.05)) return null
    const g = (hit.object as THREE.Mesh).geometry, { a, b, c } = hit.face, w = hit.barycoord, read = (name: string) => { const x = g.getAttribute(name); return x.getX(a) * w.x + x.getX(b) * w.y + x.getX(c) * w.z }
    const p = hit.object.worldToLocal(hit.point.clone()), at: Vec3 = [p.x, p.y, p.z], depth = nearest(this.measures.contours.outer, at).distance, left = nearest(this.measures.contours.pulp, at).distance
    return { layer: hit.object.name === 'cap' ? 'enamel' : read('aDepth') < 1 ? 'cementum' : 'dentin', depth, left, progress: depth / (depth + left || 1) }
  }
  crownMeshes() { return this.solid.filter((m) => m.visible && m.material === this.crown) }
  rootMeshes() { return this.solid.filter((m) => m.visible && m.material === this.root) }
  get range(): [number, number] { const [a, b] = this.cut.range, k = 0.42 * (b - a); return [-k, k] }
  dispose() { this.trash.forEach((t) => t.dispose()) }
}
