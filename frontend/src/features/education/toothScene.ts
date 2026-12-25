// One lower molar in its gum: draws whatever the stage model says. No React in here.
import * as THREE from 'three'
import type { TeethAsset, ToothModel } from '@/features/clinical/teeth3d/asset'
import { cutOf } from '@/features/clinical/teeth3d/anatomy'
import { Hero } from '@/features/clinical/teeth3d/hero'
import { gumSkin, studio, type Skin } from '@/features/clinical/teeth3d/materials'
import { diseaseUniforms, infect, type Part } from './disease'
import type { Visuals } from './stages'

const FDI = 46
const FOV = 22, TAN = Math.tan((FOV / 2) * (Math.PI / 180))
/** Where the gum ends below the neck while the tooth is closed, mm. */
const SUNK = 7.5
/** Cross-section of the gum: distance out from the tooth, height against the neck. */
const PROFILE: readonly [number, number][] = [[0.02, -0.3], [0.1, 0.3], [0.5, 0.6], [1.15, 0.15], [1.8, -1.6], [2.4, -4], [2.9, -6.8], [3.2, -9], [3.4, -11.5]]
const SECTORS = 72
const mix = THREE.MathUtils.lerp

interface Collar { geometry: THREE.BufferGeometry; skin: Skin<THREE.MeshPhysicalMaterial>; from: number }

/** Radius and height of the neck line around the tooth. */
function neckLine(model: ToothModel) {
  const sums = Array.from({ length: SECTORS }, () => [0, 0, 0] as [number, number, number])
  for (let i = 0; i < model.outer.length / 3; i++) {
    if (Math.abs(model.shade[i * 4 + 3]! - 0.5) * 4 > 0.6) continue
    const x = model.outer[i * 3]!, y = model.outer[i * 3 + 1]!, z = model.outer[i * 3 + 2]!
    const s = sums[Math.floor(((Math.atan2(z, x) / (2 * Math.PI) + 1) % 1) * SECTORS) % SECTORS]!
    s[0] += Math.hypot(x, z); s[1] += y; s[2]++
  }
  const near = (i: number) => {
    for (let k = 0; k < SECTORS; k++) for (const j of [(i + k) % SECTORS, (i - k + SECTORS) % SECTORS]) {
      const [r, y, n] = sums[j]!
      if (n) return { r: r / n, y: y / n }
    }
    return { r: 4, y: 0 }
  }
  let line = Array.from({ length: SECTORS }, (_, i) => near(i))
  for (let pass = 0; pass < 3; pass++) line = line.map((p, i) => { const a = line[(i + SECTORS - 1) % SECTORS]!, b = line[(i + 1) % SECTORS]!; return { r: (a.r + 2 * p.r + b.r) / 4, y: (a.y + 2 * p.y + b.y) / 4 } })
  return line
}

export class ToothScene {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 8, 600)
  private readonly rig = new THREE.Group()
  private readonly stand = new THREE.Group()
  private readonly brush = new THREE.Group()
  private readonly hero: Hero
  private readonly model: ToothModel
  private readonly disease = diseaseUniforms()
  private readonly skins: Skin[] = []
  private readonly pulps: Skin[] = []
  private readonly collars: Collar[] = []
  private readonly neck: { r: number; y: number }[]
  private readonly trash: { dispose: () => void }[] = []
  private readonly observer: ResizeObserver
  private readonly enamel: number
  private readonly toPulp: number
  private readonly facing: number
  private readonly host: HTMLElement
  private yaw = 0.45
  private pitch = 0.42
  private swollen = -1
  private width = 1
  private height = 1
  private visuals: Visuals
  private time = 0

  constructor(host: HTMLElement, asset: TeethAsset, first: Visuals, onLost: (lost: boolean) => void) {
    const model = asset.teeth.get(FDI)
    if (!model) throw new Error('teeth asset: tooth missing')
    this.host = host; this.model = model; this.visuals = first
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const canvas = this.renderer.domElement
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab'
    canvas.setAttribute('aria-hidden', 'true')
    host.append(canvas)
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost(true) })
    canvas.addEventListener('webglcontextrestored', () => { onLost(false); this.draw() })

    const key = new THREE.DirectionalLight('#fff4e6', 2); key.position.set(-20, 40, 60)
    const environment = studio(this.renderer)
    this.scene.environment = environment
    this.trash.push(environment)
    this.scene.add(key, this.rig); this.rig.add(this.stand)

    this.hero = new Hero(model, FDI)
    this.hero.setCut('along', 0)
    this.trash.push(this.hero)
    this.stand.add(this.hero.group)
    const cut = cutOf(model, 'along')
    this.facing = cut.side

    // the lesion starts in the fissure in the middle of the chewing surface, on the plane of the cut
    const top = (surface: Float32Array, radius: number) => {
      const z = cut.at(model.crown * 0.8)
      let y = -Infinity
      for (let i = 0; i < surface.length; i += 3) if (Math.hypot(surface[i]!, surface[i + 2]! - z) < radius) y = Math.max(y, surface[i + 1]!)
      return Number.isFinite(y) ? y : 0
    }
    const surface = top(model.outer, 0.9)
    this.disease.uCentre.value.set(0, surface, cut.at(surface))
    this.enamel = Math.max(1, surface - top(model.dentin, 1.2))
    this.toPulp = Math.max(this.enamel + 1, surface - top(model.pulp, 2))

    const seen = new Set<THREE.Material>()
    this.hero.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as Skin | undefined
      if (!m?.u || seen.has(m)) return
      seen.add(m); this.skins.push(m)
      const kind = m.customProgramCacheKey()
      const part: Part | null = kind === 'teeth-tooth' ? 'outer' : kind === 'teeth-inner' ? 'inner' : kind.startsWith('teeth-face') ? 'face' : null
      if (part) infect(m, part, this.disease, part === 'inner' ? 0.05 : 0)
      if (kind === 'teeth-pulp') this.pulps.push(m)
      if (m.u.uAccent) m.u.uAccent.value = new THREE.Color('#f1e7d6')
    })

    this.neck = neckLine(model)
    this.buildGum()
    this.buildBrush()
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(host)
    this.resize()
  }

  private buildGum() {
    const half = SECTORS / 2, rows = PROFILE.length
    // two halves: the one towards the viewer melts away for the cut
    for (const from of this.facing > 0 ? [0, half] : [half, 0]) {
      const index: number[] = [], shade = new Float32Array((half + 1) * rows * 2)
      for (let i = 0; i <= half; i++) for (let k = 0; k < rows; k++) {
        shade.set([k === 0 ? 0.55 : 1, Math.max(0, 0.6 - PROFILE[k]![1]) / 12], (i * rows + k) * 2)
        if (i < half && k + 1 < rows) { const a = i * rows + k, b = a + rows; index.push(a, b, a + 1, a + 1, b, b + 1) }
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((half + 1) * rows * 3), 3))
      geometry.setAttribute('aShade', new THREE.BufferAttribute(shade, 2))
      geometry.setIndex(index)
      const skin = gumSkin()
      skin.u.uAccent!.value = new THREE.Color('#e59a93')
      const mesh = new THREE.Mesh(geometry, skin)
      mesh.frustumCulled = false
      this.stand.add(mesh)
      this.collars.push({ geometry, skin, from })
      this.trash.push(geometry, skin)
    }
  }

  /** Swelling moves the margin out and up. */
  private shapeGum(inflamed: number) {
    if (Math.abs(inflamed - this.swollen) < 0.01) return
    this.swollen = inflamed
    const half = SECTORS / 2, rows = PROFILE.length
    for (const { geometry, from } of this.collars) {
      const position = geometry.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i <= half; i++) {
        const sector = (from + i) % SECTORS, angle = ((from + i + 0.5) / SECTORS) * Math.PI * 2, neck = this.neck[sector]!
        PROFILE.forEach(([out, up], k) => {
          const puff = inflamed * Math.max(0, 1 - k / 5), r = neck.r + out + puff * 0.45
          position.setXYZ(i * rows + k, Math.cos(angle) * r, neck.y + up + puff * 0.35, Math.sin(angle) * r)
        })
      }
      position.needsUpdate = true
      geometry.computeVertexNormals()
    }
    for (const { skin } of this.collars) {
      ;(skin.u.uLight!.value as THREE.Color).set('#e59a93').lerp(new THREE.Color('#dc4f4a'), inflamed)
      ;(skin.u.uDeep!.value as THREE.Color).set('#a94a50').lerp(new THREE.Color('#861522'), inflamed)
    }
  }

  private buildBrush() {
    const keep = <T extends { dispose: () => void }>(x: T) => { this.trash.push(x); return x }
    const plastic = keep(new THREE.MeshPhysicalMaterial({ color: '#2dd4bf', roughness: 0.25, clearcoat: 0.8 }))
    const nylon = keep(new THREE.MeshStandardMaterial({ color: '#eef6ff', roughness: 0.4 }))
    const head = new THREE.Mesh(keep(new THREE.CapsuleGeometry(1.6, 6, 6, 16)), plastic)
    head.rotation.z = Math.PI / 2; head.scale.set(0.55, 1, 1.5); head.position.y = 3.6
    const handle = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.8, 1.1, 20, 16)), plastic)
    handle.rotation.z = Math.PI / 2 + 0.12; handle.position.set(14, 4.8, 0)
    const bristles = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.2, 0.16, 3, 6)), nylon, 40)
    const at = new THREE.Matrix4()
    for (let i = 0; i < 40; i++) bristles.setMatrixAt(i, at.makeTranslation((i % 10) * 0.75 - 3.4, 1.7, Math.floor(i / 10) * 1.05 - 1.6))
    this.trash.push(bristles)
    this.brush.add(head, handle, bristles)
    this.stand.add(this.brush)
  }

  /** Draws a moment; `time` (seconds) drives the pulse and the brush. */
  set(visuals: Visuals, time: number) {
    this.visuals = visuals; this.time = time
    this.draw()
  }

  rotate(yaw: number, pitch: number) {
    this.yaw += yaw
    this.pitch = THREE.MathUtils.clamp(this.pitch + pitch, -0.35, 1.2)
    this.draw()
  }

  private draw() {
    const v = this.visuals, { model, hero, disease } = this
    const depth = v.depth <= 1 ? v.depth * this.enamel : this.enamel + (v.depth - 1) * (this.toPulp - this.enamel)
    disease.uHole.value.set(v.cavity * 3.6, depth)
    disease.uStain.value.set(v.stain * 3.8, v.stain * Math.max(3.2, depth + 1.1), v.stain)
    disease.uChalk.value = v.chalk; disease.uPlaque.value = v.plaque; disease.uYellow.value = v.yellow; disease.uTartar.value = v.tartar

    // 0.33 of the viewer's opening is the point at which the halves stand apart and nothing is lifted yet
    hero.pose(v.reveal * 0.33, this.time, true)
    for (const m of this.skins) {
      if (m.u.uGlow) m.u.uGlow.value = 0
      if (m.u.uDim) m.u.uDim.value = 0
      if (m.u.uSunk) m.u.uSunk.value = v.reveal > 0.02 ? 1e4 : SUNK
      if (m.u.uDissolve) (m.u.uDissolve.value as THREE.Vector4).x = 1 - v.presence
    }
    for (const p of this.pulps) p.u.uBeat!.value = Number(p.u.uBeat!.value) * (1 + v.ache * 3)
    hero.group.visible = v.presence > 0.01
    hero.group.position.y = (1 - v.presence) * 5

    this.shapeGum(v.gum)
    ;(this.collars[0]!.skin.u.uDissolve!.value as THREE.Vector4).set(v.reveal, -12, 14, 0)

    this.brush.visible = v.brush > 0.01
    this.brush.position.set(Math.sin(this.time * 5) * 2.2, model.crown + 0.2 + (1 - v.brush) * 6, 0)

    const bottom = mix(-SUNK - 1, -model.root - 0.5, v.reveal), top = model.crown + 1.5 + v.brush * 4.5
    // a spot on the chewing surface hides behind the cusps: tip the tooth and come closer while it is closed
    const look = Math.max(v.chalk, Math.min(1, v.stain * 2)) * (1 - v.reveal) * v.presence
    // the opened half swings out to one side: keep the pair in the middle
    this.stand.position.set(-hero.hinge.x * 5.5 * hero.spread, -mix((bottom + top) / 2, model.crown * 0.7, look), 0)
    this.rig.rotation.set(this.pitch * (1 - 0.7 * v.reveal) + 0.62 * look, this.yaw * (1 - v.reveal) - (this.facing < 0 ? Math.PI * v.reveal : 0), 0)
    const tall = mix((top - bottom) * 1.1, 15, look), wide = mix(mix(19, 30, v.reveal), 15, look)
    const distance = Math.max(tall / 2 / TAN, wide / 2 / TAN / this.camera.aspect)
    this.camera.position.set(0, 0, distance + 6)
    this.renderer.render(this.scene, this.camera)
  }

  private resize() {
    this.width = Math.max(1, this.host.clientWidth); this.height = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(this.width, this.height, false)
    this.camera.aspect = this.width / this.height
    this.camera.updateProjectionMatrix()
    this.draw()
  }

  dispose() {
    this.observer.disconnect()
    this.trash.forEach((t) => t.dispose())
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
