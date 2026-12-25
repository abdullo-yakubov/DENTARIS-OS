// Both dental arches: every tooth as living tissue and as a hologram, the pulps for the see-through look, and the gums.
import * as THREE from 'three'
import type { ArchId, TeethAsset, ToothModel } from './asset'
import { isLeft, isPosterior, isUpper, rightTwin, SURFACES, type SurfaceId } from './anatomy'
import { surfaceGeometry, surfaceOf } from './hero'
import { glassSkin, gumSkin, toothSkin, type Skin } from './materials'
import { normals, STRIDE } from './section'

export type GumMode = 'solid' | 'glass' | 'hidden'
/** Colour and pattern of the record drawn on a surface; pattern ids are listed in materials.ts. */
export interface Paint { color: string; pattern: number }
export type ToothPaint = Partial<Record<SurfaceId, Paint>>

export function paintSkin(skin: Skin, paint: ToothPaint | undefined) {
  const marks = skin.u.uMarks!.value as THREE.Vector4[], patterns = skin.u.uPatterns!.value as number[], c = new THREE.Color()
  SURFACES.forEach((s, i) => {
    const p = paint?.[s]
    if (p) { c.set(p.color); marks[i]!.set(c.r, c.g, c.b, 1); patterns[i] = p.pattern } else marks[i]!.set(0, 0, 0, 0)
  })
}

export interface JawTooth {
  fdi: number; model: ToothModel; upper: boolean
  mesh: THREE.Mesh<THREE.BufferGeometry, Skin<THREE.MeshPhysicalMaterial>>
  shell: THREE.Mesh<THREE.BufferGeometry, Skin<THREE.ShaderMaterial>>
  pulp: THREE.Mesh
}

/** Axis of the jaw joint, mm. */
const CONDYLE = new THREE.Vector3(0, 42, -71)

export class Jaws {
  readonly root = new THREE.Group()
  readonly upper = new THREE.Group()
  readonly lower = new THREE.Group()
  readonly teeth = new Map<number, JawTooth>()
  /** Shared by all materials: the level that separates tissue from hologram, and the brightness of the hologram. */
  readonly scan = { value: 1e4 }
  readonly strength = { value: 1 }
  readonly time = { value: 0 }
  /** Roots end inside the gum, so nothing sticks out of its far edge. */
  private readonly sunk = { value: 1e4 }
  private readonly gums: { solid: THREE.Mesh; glass: THREE.Mesh }[] = []
  private readonly trash: { dispose: () => void }[] = []
  private readonly hinge = new THREE.Group()

  constructor(asset: TeethAsset, rows: { upper: number[]; lower: number[] }) {
    this.hinge.position.copy(CONDYLE); this.hinge.add(this.lower); this.lower.position.copy(CONDYLE).negate()
    this.upperPose.add(this.upper); this.lowerPose.add(this.hinge); this.root.add(this.upperPose, this.lowerPose)
    const share = <T extends Skin>(skin: T): T => {
      skin.u.uScan = this.scan
      if (skin.u.uSunk) skin.u.uSunk = this.sunk
      if (skin.u.uStrength) { skin.u.uStrength = this.strength; skin.u.uTime = this.time }
      this.trash.push(skin)
      return skin
    }
    const pulpSkin = share(glassSkin('#ff7a5c', { rim: 0.75, fill: 0.16, power: 1.4 }))
    const shapes = new Map<number, { outer: THREE.BufferGeometry; pulp: THREE.BufferGeometry }>()
    const shape = (model: ToothModel) => {
      let s = shapes.get(model.fdi)
      if (!s) {
        const sphere = new THREE.Sphere(new THREE.Vector3(0, (model.crown - model.root) / 2, 0), (model.crown + model.root) * 0.62), posterior = isPosterior(model.fdi)
        const make = (position: Float32Array) => { const { data, index } = surfaceOf(model, position, posterior), g = surfaceGeometry(new THREE.InterleavedBuffer(data, STRIDE), index, sphere); this.trash.push(g); return g }
        shapes.set(model.fdi, (s = { outer: make(model.outer), pulp: make(model.pulp) }))
      }
      return s
    }
    for (const fdi of [...rows.upper, ...rows.lower]) {
      const model = asset.teeth.get(rightTwin(fdi))
      if (!model) continue
      const { outer, pulp } = shape(model), upper = isUpper(fdi)
      const mesh = new THREE.Mesh(outer, share(toothSkin())), shell = new THREE.Mesh(outer, share(glassSkin('#7cc8f5', { surface: true }))), inside = new THREE.Mesh(pulp, pulpSkin)
      const [x, y, z] = model.origin, [qx, qy, qz, qw] = model.rotation
      for (const m of [mesh, shell, inside]) {
        if (isLeft(fdi)) { m.position.set(-x, y, z); m.quaternion.set(qx, -qy, -qz, qw); m.scale.x = -1 } else { m.position.set(x, y, z); m.quaternion.set(qx, qy, qz, qw) }
      }
      mesh.userData.fdi = shell.userData.fdi = fdi
      shell.renderOrder = 6; inside.renderOrder = 5
      ;(upper ? this.upper : this.lower).add(mesh, shell, inside)
      this.teeth.set(fdi, { fdi, model, upper, mesh, shell, pulp: inside })
    }
    const primary = rows.upper[0]! > 50, solid = share(gumSkin()), glass = share(glassSkin('#ff9c94', { rim: 0.42, fill: 0.02, power: 2.8, side: THREE.DoubleSide }))
    // on the hologram the gum follows the same light as the teeth, but as a glass gum it stays visible above living teeth
    glass.u.uScan = this.gumScan
    for (const [id, jaw] of [[primary ? 'upperPrimary' : 'upperPermanent', this.upper], [primary ? 'lowerPrimary' : 'lowerPermanent', this.lower]] as [ArchId, THREE.Group][]) {
      const gum = asset.gums.get(id)
      if (!gum) continue
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(gum.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normals(gum.position, gum.index), 3))
      g.setAttribute('aShade', new THREE.BufferAttribute(gum.shade, 2)); g.setIndex(new THREE.BufferAttribute(gum.index, 1))
      this.trash.push(g)
      // the asset keeps the right half, the left one is its mirror image
      for (const side of [1, -1]) {
        const pair = { solid: new THREE.Mesh(g, solid), glass: new THREE.Mesh(g, glass) }
        pair.solid.scale.x = pair.glass.scale.x = side; pair.glass.renderOrder = 7
        jaw.add(pair.solid, pair.glass); this.gums.push(pair)
      }
    }
  }
  /** Posed by the stage for the unfolded views. */
  readonly upperPose = new THREE.Group()
  readonly lowerPose = new THREE.Group()
  private readonly gumScan = { value: -1e4 }

  /** 0 closed, 1 wide open. */
  bite(open: number) { this.hinge.rotation.x = open * 0.44 }

  /** holo: 0 living tissue, 1 hologram; in between the border sweeps down through the jaws. */
  look(holo: number, gums: GumMode, absent: number | null) {
    const reach = 82
    this.scan.value = holo <= 0 ? 1e4 : holo >= 1 ? -1e4 : reach - 2 * reach * holo
    this.sunk.value = gums === 'solid' ? 6.2 : 1e4
    this.gumScan.value = gums === 'glass' ? -1e4 : this.scan.value
    for (const t of this.teeth.values()) {
      const here = t.fdi !== absent
      t.mesh.visible = here && holo < 1; t.shell.visible = here && holo > 0; t.pulp.visible = here && holo > 0
    }
    for (const g of this.gums) { g.solid.visible = gums === 'solid' && holo < 1; g.glass.visible = gums === 'glass' || (gums === 'solid' && holo > 0) }
  }
  glow(fdi: number, value: number) { const t = this.teeth.get(fdi); if (t) t.mesh.material.u.uGlow!.value = t.shell.material.u.uGlow!.value = value }
  paint(all: Map<number, ToothPaint>) { for (const t of this.teeth.values()) { paintSkin(t.mesh.material, all.get(t.fdi)); paintSkin(t.shell.material, all.get(t.fdi)) } }
  dispose() { this.trash.forEach((t) => t.dispose()) }
}
