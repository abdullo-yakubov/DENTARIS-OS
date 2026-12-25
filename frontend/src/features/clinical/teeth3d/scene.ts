// The stage: camera, light, the jaws, the tooth in focus and every movement between them. No React in here.
import * as THREE from 'three'
import type { TeethAsset, Vec3 } from './asset'
import { isPosterior, naturalAxis, place, rightTwin, surfaceAt, type CutMeasures, type SurfaceId } from './anatomy'
import { Hero, STOPS, type Probe } from './hero'
import { Jaws, paintSkin, type GumMode, type ToothPaint } from './jaws'
import { backdrop, haloSkin, studio } from './materials'
import type { CutAxis } from './section'

export type View = 'front' | 'right' | 'left' | 'upper' | 'lower' | 'flat'
export const VIEWS: readonly View[] = ['front', 'right', 'left', 'upper', 'lower', 'flat']
export interface Insets { left: number; right: number; top: number; bottom: number }
/** A distance or a point of the focused tooth in canvas pixels; the overlay draws the label. */
export interface Pin { id: string; from: [number, number]; to: [number, number]; alpha: number }
export interface StageEvents {
  onPick: (fdi: number, surface: SurfaceId | null, focused: boolean) => void
  onHover: (fdi: number | null) => void
  onOpen: (open: number, playing: boolean) => void
  onCut: (measures: CutMeasures, range: [number, number]) => void
  onProbe: (probe: Probe | null, x: number, y: number) => void
  onLabel: (fdi: number, x: number, y: number, alpha: number) => void
  onPins: (pins: Pin[]) => void
  onLost: (lost: boolean) => void
}

/** A number that glides to its target. */
class Glide {
  now: number; to: number
  private readonly rate: number
  constructor(value: number, rate: number) { this.now = this.to = value; this.rate = rate }
  set(value: number, instant = false) { this.to = value; if (instant) this.now = value }
  step(dt: number): boolean {
    if (this.now === this.to) return false
    this.now += (this.to - this.now) * (1 - Math.exp(-this.rate * dt))
    if (Math.abs(this.to - this.now) < 4e-4 * Math.max(1, Math.abs(this.to))) this.now = this.to
    return true
  }
}
interface Pose { yaw: number; pitch: number; up: [turn: number, y: number, x?: number]; low: [turn: number, y: number, x?: number]; size: [w: number, h: number] }

const FOV = 22, TAN = Math.tan((FOV / 2) * (Math.PI / 180)), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
const smooth = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k) }
const PLAY_SECONDS = 7

export class Stage {
  readonly canvas: HTMLCanvasElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 8, 1400)
  private readonly back = backdrop()
  private readonly halo = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), haloSkin())
  private readonly asset: TeethAsset
  private readonly events: StageEvents
  private readonly host: HTMLElement
  private readonly calm: boolean
  private readonly stops: (() => void)[] = []

  private jaws: Jaws | null = null
  private primary = false
  private hero: Hero | null = null
  private paints = new Map<number, ToothPaint>()
  private selected: number | null = null
  private hovered: number | null = null
  private gums: GumMode = 'solid'
  private view: View = 'front'

  private readonly yaw = new Glide(-0.42, 7)
  private readonly pitch = new Glide(0.1, 7)
  private readonly heroYaw = new Glide(-0.2, 8)
  private readonly heroPitch = new Glide(0.12, 8)
  private readonly zoom = new Glide(1, 9)
  private readonly heroZoom = new Glide(1, 9)
  private readonly wide = new Glide(76, 6)
  private readonly tall = new Glide(64, 6)
  private readonly upTurn = new Glide(0, 5)
  private readonly upY = new Glide(0, 5)
  private readonly lowTurn = new Glide(0, 5)
  private readonly lowY = new Glide(0, 5)
  private readonly upX = new Glide(0, 5)
  private readonly lowX = new Glide(0, 5)
  private readonly gape = new Glide(0.12, 7)
  private readonly holo = new Glide(0, 2.6)
  private readonly fly = new Glide(0, 4.2)
  private readonly open = new Glide(0, 5)
  private readonly shiftX = new Glide(0, 7)
  private readonly shiftY = new Glide(0, 7)
  private readonly glides = [this.yaw, this.pitch, this.heroYaw, this.heroPitch, this.zoom, this.heroZoom, this.wide, this.tall, this.upTurn, this.upY, this.lowTurn, this.lowY, this.upX, this.lowX, this.gape, this.holo, this.fly, this.open, this.shiftX, this.shiftY]

  private xray = false
  private alive = true
  private playing = false
  private leaving = false
  private pendingCut: [CutAxis, number] | null = null
  private insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 }
  private width = 1
  private height = 1
  private frame = 0
  private last = 0
  private life = 0
  private slow = 0
  private ratio: number
  private seen = true
  private dead = false
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private moved = 0
  private pinch = 0
  private readonly ray = new THREE.Raycaster()
  private pointer: { x: number; y: number } | null = null
  private pointerDirty = false

  constructor(host: HTMLElement, asset: TeethAsset, events: StageEvents, calm: boolean) {
    this.host = host; this.asset = asset; this.events = events; this.calm = calm
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.ratio = Math.min(window.devicePixelRatio, 2)
    this.renderer.setPixelRatio(this.ratio)
    this.canvas = this.renderer.domElement
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab'
    host.prepend(this.canvas)
    const key = new THREE.DirectionalLight('#fff4e6', 2); key.position.set(-20, 40, 60)
    this.halo.visible = false; this.halo.renderOrder = 1
    this.scene.environment = studio(this.renderer)
    this.scene.add(this.back, key, this.halo)
    this.listen()
    this.resize()
  }

  // ---- what the interface asks for ----

  setDentition(rows: { upper: number[]; lower: number[] }) {
    this.dropHero(); this.fly.set(0, true)
    if (this.jaws) { this.scene.remove(this.jaws.root); this.jaws.dispose() }
    this.primary = rows.upper[0]! > 50
    this.jaws = new Jaws(this.asset, rows)
    this.jaws.paint(this.paints); this.scene.add(this.jaws.root)
    this.hovered = null
    this.setView(this.view, true)
    // the first look: the scanner builds living jaws out of the hologram
    if (!this.calm) { this.holo.set(1, true); this.yaw.now = this.yaw.to - 0.7 }
    this.holo.set(this.xray ? 1 : 0, this.calm)
    this.invalidate()
  }
  setPaint(all: Map<number, ToothPaint>) {
    this.paints = all; this.jaws?.paint(all)
    if (this.hero) this.paintHero()
    this.invalidate()
  }
  setSelected(fdi: number | null) { this.selected = fdi; this.invalidate() }
  setView(view: View, instant = false) {
    this.view = view
    const p = this.pose(view), now = instant || this.calm
    // turn the short way round
    this.yaw.now = Math.atan2(Math.sin(this.yaw.now - p.yaw), Math.cos(this.yaw.now - p.yaw)) + p.yaw
    this.yaw.set(p.yaw, now); this.pitch.set(p.pitch, now); this.zoom.set(1, now)
    this.upTurn.set(p.up[0], now); this.upY.set(p.up[1], now); this.lowTurn.set(p.low[0], now); this.lowY.set(p.low[1], now)
    this.upX.set(p.up[2] ?? 0, now); this.lowX.set(p.low[2] ?? 0, now)
    this.wide.set(p.size[0], now); this.tall.set(p.size[1], now)
    this.invalidate()
  }
  setGums(mode: GumMode) { this.gums = mode; this.invalidate() }
  setGape(value: number) { this.gape.set(value, this.calm); this.invalidate() }
  setXray(on: boolean) { this.xray = on; this.updateHolo(); this.invalidate() }
  setAlive(on: boolean) { this.alive = on; this.invalidate() }
  setInsets(i: Insets) { this.insets = i; this.shift(); this.refit(); this.invalidate() }
  zoomBy(k: number) { const z = this.hero ? this.heroZoom : this.zoom; z.set(Math.min(2.6, Math.max(0.7, z.to * k)), this.calm); this.invalidate() }
  turnBy(yaw: number, pitch: number) {
    const [a, b] = this.hero ? [this.heroYaw, this.heroPitch] : [this.yaw, this.pitch]
    a.set(a.to + yaw, this.calm); b.set(Math.min(1.35, Math.max(-1.35, b.to + pitch)), this.calm); this.invalidate()
  }

  /** Takes a tooth out of the jaw. The cut is the one that anatomical atlases use for it. */
  focus(fdi: number): boolean {
    const model = this.asset.teeth.get(rightTwin(fdi))
    if (!model || !this.jaws?.teeth.has(fdi)) return false
    this.dropHero()
    this.hero = new Hero(model, fdi)
    this.hero.group.userData.fdi = fdi
    this.paintHero(); this.applyCut(naturalAxis(fdi), 0)
    this.scene.add(this.hero.group)
    this.leaving = this.playing = false
    this.open.set(0, true); this.heroYaw.set(-0.2, true); this.heroPitch.set(0.12, true); this.heroZoom.set(1, true)
    this.fly.set(0, true); this.fly.set(1, this.calm)
    this.shift(); this.updateHolo(); this.invalidate()
    return true
  }
  /** Closes the tooth and puts it back into its socket. */
  leave() {
    if (!this.hero || this.leaving) return
    this.leaving = true; this.playing = false
    this.setOpen(0); this.fly.set(this.open.now > 0.08 ? 1 : 0, this.calm)
    if (this.calm) this.dropHero()
    this.shift(); this.updateHolo(); this.invalidate()
  }
  setOpen(value: number) {
    this.playing = false; this.open.set(value, this.calm)
    // a glide reports every step, a jump has to report itself
    if (this.calm) this.events.onOpen(value, false)
    this.invalidate()
  }
  play() {
    if (!this.hero) return
    if (this.calm) { this.setOpen(STOPS.pulp); return }
    if (this.open.to > 0.98) this.open.set(0, true)
    this.open.to = this.open.now; this.playing = true; this.invalidate()
  }
  pause() { this.playing = false; this.events.onOpen(this.open.now, false) }
  setCut(axis: CutAxis, shift: number) { this.pendingCut = [axis, shift]; this.invalidate() }

  dispose() {
    this.dead = true; cancelAnimationFrame(this.frame)
    this.stops.forEach((s) => s())
    this.dropHero(); this.jaws?.dispose()
    this.back.geometry.dispose(); this.back.material.dispose(); this.halo.geometry.dispose(); this.halo.material.dispose()
    this.scene.environment?.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.canvas.remove()
  }

  // ---- poses ----

  private pose(view: View): Pose {
    // depth of the arch is the height of the unfolded picture
    const half = this.primary ? 20 : 29, middle = this.primary ? -4 : 5, flat = Math.PI / 2, wide = this.primary ? 56 : 72, away = 170
    switch (view) {
      case 'front': return { yaw: 0, pitch: 0.08, up: [0, 0], low: [0, 0], size: [wide, this.primary ? 40 : 53] }
      case 'right': return { yaw: 1.2, pitch: 0.08, up: [0, 0], low: [0, 0], size: [wide, this.primary ? 40 : 53] }
      case 'left': return { yaw: -1.2, pitch: 0.08, up: [0, 0], low: [0, 0], size: [wide, this.primary ? 40 : 53] }
      case 'upper': return { yaw: 0, pitch: 0, up: [-flat, middle], low: [0, -away], size: [wide, half * 2 + 12] }
      case 'lower': return { yaw: 0, pitch: 0, up: [0, away], low: [flat, -middle], size: [wide, half * 2 + 12] }
      case 'flat':
        // on a wide canvas the arches lie side by side
        if (this.sideBySide()) return { yaw: 0, pitch: 0, up: [-flat, middle, -wide / 2], low: [flat, -middle, wide / 2], size: [wide * 2, half * 2 + 12] }
        return { yaw: 0, pitch: 0, up: [-flat, middle + half + 3], low: [flat, -middle - half - 3], size: [wide, half * 4 + 20] }
    }
  }
  private sideBySide() { const [w, h] = this.free(); return w > h * 1.15 }
  private refit() {
    if (this.view !== 'flat') return
    const p = this.pose('flat')
    this.upX.set(p.up[2] ?? 0, this.calm); this.lowX.set(p.low[2] ?? 0, this.calm); this.upY.set(p.up[1], this.calm); this.lowY.set(p.low[1], this.calm)
    this.wide.set(p.size[0], this.calm); this.tall.set(p.size[1], this.calm)
  }
  private updateHolo() { this.holo.set(this.xray || (this.hero && !this.leaving) ? 1 : 0, this.calm) }
  private shift() {
    // the picture is centred in the part of the canvas that is not covered by panels
    const { left, right, top, bottom } = this.insets
    this.shiftX.set((right - left) / 2, this.calm); this.shiftY.set((bottom - top) / 2, this.calm)
  }
  private free(): [number, number] { const i = this.insets; return [Math.max(120, this.width - i.left - i.right), Math.max(120, this.height - i.top - i.bottom)] }
  /** Distance at which a box of w x h mm fills the free part of the canvas. */
  private distance(w: number, h: number) { const [fw, fh] = this.free(); return Math.max((h / fh) * this.height, (w / fw) * this.height) / (2 * TAN) }

  private paintHero() {
    const h = this.hero
    if (!h) return
    const p = this.paints.get(h.group.userData.fdi as number)
    paintSkin(h.crown, p); paintSkin(h.shell, p)
  }
  private applyCut(axis: CutAxis, shift: number) {
    const h = this.hero
    if (!h) return
    if (axis !== h.axis) shift = 0
    h.setCut(axis, shift)
    this.events.onCut(h.measures, h.range)
  }
  private dropHero() {
    if (!this.hero) return
    this.scene.remove(this.hero.group); this.hero.dispose(); this.hero = null
    this.leaving = this.playing = false; this.halo.visible = false
    this.events.onPins([]); this.events.onProbe(null, 0, 0)
    this.shift(); this.updateHolo()
  }

  // ---- frame ----

  invalidate() { if (!this.frame && !this.dead && this.seen) this.frame = requestAnimationFrame(this.tick) }

  private readonly tick = (now: number) => {
    this.frame = 0
    if (this.dead) return
    const gap = now - this.last, busy = this.glides.some((g) => g.now !== g.to) || this.playing
    const living = !!this.hero && this.alive && !this.calm && (this.open.now > 0.02 || this.fly.now > 0.5)
    // breathing alone does not need more than 30 frames per second
    if (living && !busy && !this.pointerDirty && this.pointers.size === 0 && gap < 30) { this.invalidate(); return }
    const dt = Math.min(gap, 50) / 1000
    this.last = now
    if (busy && gap < 400) this.watch(gap)
    if (living) this.life += dt

    for (const g of this.glides) if (!(g === this.open && this.playing)) g.step(dt)
    if (this.playing) {
      const next = Math.min(1, this.open.now + dt / this.pace())
      this.open.now = this.open.to = next
      if (next >= 1) this.playing = false
      this.events.onOpen(next, this.playing)
    } else if (this.hero && busy) this.events.onOpen(this.open.now, false)
    if (this.leaving) {
      if (this.fly.to === 1 && this.open.now < 0.08) this.fly.set(0)
      if (this.fly.to === 0 && this.fly.now < 0.004) this.dropHero()
    }
    if (this.pendingCut) { this.applyCut(...this.pendingCut); this.pendingCut = null }

    this.arrange()
    if (this.pointerDirty) { this.pointerDirty = false; this.hover() }
    this.renderer.render(this.scene, this.camera)
    this.project()
    if (living || this.playing || this.glides.some((g) => g.now !== g.to)) this.invalidate()
  }
  /** Seconds for the whole way; the film slows down where there is something to read. */
  private pace() { const o = this.open.now, rest = Math.min(Math.abs(o - STOPS.enamel), Math.abs(o - STOPS.dentin)); return PLAY_SECONDS * (rest < 0.03 ? 3.4 : 0.8) }
  /** Weak video cards get fewer pixels instead of fewer frames. */
  private watch(gap: number) {
    this.slow = this.slow * 0.92 + (gap > 36 ? 1 : 0) * 0.08
    if (this.slow > 0.6 && this.ratio > 0.8) { this.slow = 0; this.ratio = Math.max(0.75, this.ratio * 0.8); this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(this.width, this.height, false) }
  }

  private arrange() {
    const { jaws, hero, camera } = this
    if (!jaws) return
    const fly = smooth(this.fly.now), closed = Math.cos(this.upTurn.now) * Math.cos(this.lowTurn.now)
    // an open mouth and bare roots need a taller frame
    const dist = this.distance(this.wide.now, this.tall.now + closed * (this.gape.now * 18 + this.holo.now * 3)) / this.zoom.now + 28 * closed
    camera.position.set(0, 0, dist + fly * 26)
    if (this.width) camera.setViewOffset(this.width, this.height, this.shiftX.now, this.shiftY.now, this.width, this.height)
    this.back.material.u.uAspect!.value = this.width / this.height
    ;(this.back.material.u.uCentre!.value as THREE.Vector2).set((-2 * this.shiftX.now) / this.width, (2 * this.shiftY.now) / this.height)

    jaws.root.rotation.set(this.pitch.now, this.yaw.now, 0)
    // turn around the middle of the arches
    jaws.upper.position.z = 6; jaws.lowerPose.position.z = 0
    jaws.upperPose.rotation.x = this.upTurn.now; jaws.lowerPose.rotation.x = this.lowTurn.now
    const flat = Math.min(1, Math.abs(this.upTurn.now) + Math.abs(this.lowTurn.now))
    jaws.upperPose.position.set(this.upX.now, this.upY.now + (1 - flat) * this.gape.now * 9, 0)
    jaws.lowerPose.position.set(this.lowX.now, this.lowY.now + (1 - flat) * this.gape.now * 9, 6 * Math.cos(this.lowTurn.now))
    jaws.bite(this.gape.now * (1 - flat))
    jaws.upperPose.visible = Math.abs(this.upY.now) < 120; jaws.lowerPose.visible = Math.abs(this.lowY.now) < 120
    jaws.strength.value = 1 - 0.8 * fly
    jaws.time.value = this.life
    const shown = hero ? (hero.group.userData.fdi as number) : null
    jaws.look(this.holo.now, this.gums, shown)
    for (const fdi of jaws.teeth.keys()) jaws.glow(fdi, hero ? 0 : fdi === this.selected ? 0.8 : fdi === this.hovered ? 0.38 : 0)

    if (hero) this.arrangeHero(hero, jaws, fly)
    this.scene.updateMatrixWorld(); camera.updateMatrixWorld()
  }
  private arrangeHero(hero: Hero, jaws: Jaws, fly: number) {
    const { model } = hero, open = this.open.now, tooth = jaws.teeth.get(hero.group.userData.fdi as number)!
    hero.pose(open, this.life, this.alive && !this.calm)
    const turned = new THREE.Quaternion().setFromAxisAngle(X, this.heroPitch.now).multiply(new THREE.Quaternion().setFromAxisAngle(Y, this.heroYaw.now))
    const q = turned.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Z, hero.upper ? Math.PI : 0)).multiply(new THREE.Quaternion().setFromAxisAngle(Y, hero.yaw * Math.min(1, open * 4)))
    const c = hero.hinge.clone().multiplyScalar(5.5 * hero.spread); c.y = (model.crown - model.root + hero.lifted) / 2; c.x *= hero.mirror
    const tall = (model.crown + model.root) * 1.24 + hero.lifted, wide = 15 + hero.spread * 13
    const at = new THREE.Vector3(0, 0, this.camera.position.z - this.distance(wide, tall) / this.heroZoom.now), goal = at.clone().sub(c.applyQuaternion(q))
    // from the socket in the jaw to the light
    jaws.root.updateWorldMatrix(true, true)
    const from = tooth.mesh.getWorldPosition(new THREE.Vector3()), turn = new THREE.Quaternion(), chain: THREE.Object3D[] = []
    for (let o: THREE.Object3D | null = tooth.mesh; o; o = o.parent) chain.unshift(o)
    for (const o of chain) turn.multiply(o.quaternion)
    const path = from.lerp(goal, fly); path.y += Math.sin(Math.PI * fly) * (hero.upper ? -6 : 6)
    hero.group.position.copy(path); hero.group.quaternion.copy(turn.slerp(q, fly))
    this.halo.visible = fly > 0.05
    const down = ((model.crown + model.root) * 0.6 + hero.lifted / 2) * (0.75 + 0.25 * fly)
    this.halo.position.copy(at).add(new THREE.Vector3(0, -down, 0).applyAxisAngle(X, this.heroPitch.now * 0.35)); this.halo.scale.setScalar(12.5 + hero.spread * 3)
    this.halo.rotation.set(-Math.PI / 2 + 0.3 + this.heroPitch.now * 0.35, 0, 0)
    const u = this.halo.material.u
    u.uTime!.value = this.life; u.uStrength!.value = fly; u.uProgress!.value = open
  }

  // ---- labels ----

  private toScreen(p: THREE.Vector3): [number, number] { const v = p.project(this.camera); return [((v.x + 1) / 2) * this.width, ((1 - v.y) / 2) * this.height] }
  private project() {
    const { jaws, hero } = this
    if (!jaws) return
    const q = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), faded = 1 - smooth(this.fly.now * 2.5), flat = Math.min(1, Math.abs(this.upTurn.now) + Math.abs(this.lowTurn.now))
    for (const t of jaws.teeth.values()) {
      const pose = t.upper ? jaws.upperPose : jaws.lowerPose
      if (faded <= 0 || !pose.visible) { this.events.onLabel(t.fdi, -99, -99, 0); continue }
      t.mesh.getWorldQuaternion(q)
      const { crown, box } = t.model
      // over the gum in front, outside the arch in the unfolded picture
      a.set(0, crown * (0.5 * flat - 0.62 * (1 - flat)), box[3] + 2.2 + 1.6 * flat); t.mesh.localToWorld(a)
      const m = t.mesh.matrixWorld, cheek = b.set(m.elements[8]!, m.elements[9]!, m.elements[10]!).normalize().z, bite = b.set(m.elements[4]!, m.elements[5]!, m.elements[6]!).normalize().z
      const alpha = faded * Math.max(smooth((cheek - 0.12) / 0.3), smooth((bite - 0.55) / 0.3))
      const [x, y] = this.toScreen(a)
      this.events.onLabel(t.fdi, x, y, alpha)
    }
    this.events.onPins(hero && this.fly.now > 0.9 && !this.leaving ? this.pins(hero) : [])
  }
  private pins(hero: Hero): Pin[] {
    const o = this.open.now, near = (stop: number, w = 0.12) => smooth((w - Math.abs(o - stop)) / 0.05), out: Pin[] = [], v = new THREE.Vector3(), { model, measures } = hero
    const add = (id: string, from: Vec3, to: Vec3, cap: [boolean, boolean], alpha: number) => { if (alpha > 0.01) out.push({ id, from: this.toScreen(hero.point(from, cap[0], v)), to: this.toScreen(hero.point(to, cap[1], v)), alpha }) }
    const whole = near(STOPS.whole, 0.08), enamel = near(STOPS.enamel), dentin = near(STOPS.dentin), pulp = near(STOPS.pulp)
    const side = model.box[1] + 1.4
    add('crown', [side, 0, 0], [side, model.crown, 0], [false, false], whole); add('root', [side, 0, 0], [side, -model.root, 0], [false, false], whole)
    add('cusp', measures.cusp.from, measures.cusp.to, [true, true], enamel); add('wall', measures.wall.from, measures.wall.to, [true, true], enamel)
    add('toPulp', measures.toPulp.from, measures.toPulp.to, [true, false], enamel); add('dentin', measures.dentin.from, measures.dentin.to, [false, false], dentin)
    if (pulp > 0.01) for (const c of model.canals) { const e = c.path[c.path.length - 1]!, p: Vec3 = [e[0], e[1], e[2]]; add(`canal:${c.name}`, p, p, [false, false], pulp) }
    return out
  }

  // ---- pointer ----

  private aim(p: { x: number; y: number }) { this.ray.setFromCamera(new THREE.Vector2((p.x / this.width) * 2 - 1, 1 - (p.y / this.height) * 2), this.camera) }
  private hit(): { fdi: number; surface: SurfaceId | null } | null {
    const { hero, jaws } = this
    const meshes = hero ? [...hero.crownMeshes(), ...hero.rootMeshes()] : jaws ? [...jaws.teeth.values()].filter((t) => (t.upper ? jaws.upperPose : jaws.lowerPose).visible).map((t) => t.mesh) : []
    // the ray must meet the hologram too, whose solid twin is hidden
    const first = this.ray.intersectObjects(meshes, false)[0]
    if (!first) return null
    const fdi = (hero ? hero.group.userData.fdi : first.object.userData.fdi) as number, model = this.asset.teeth.get(rightTwin(fdi))!
    const p = first.object.worldToLocal(first.point.clone()), at = place(model, p.x, p.y, p.z)
    return { fdi, surface: at[1] > 0.06 ? surfaceAt(at, isPosterior(fdi)) : null }
  }
  private hover() {
    if (!this.pointer) { if (this.hovered !== null) { this.hovered = null; this.events.onHover(null); this.invalidate() } this.events.onProbe(null, 0, 0); return }
    this.aim(this.pointer)
    if (this.hero) { this.events.onProbe(this.open.now > 0.05 && this.open.now < 0.9 ? this.hero.probe(this.ray) : null, this.pointer.x, this.pointer.y); return }
    const fdi = this.hit()?.fdi ?? null
    if (fdi !== this.hovered) { this.hovered = fdi; this.canvas.style.cursor = fdi ? 'pointer' : 'grab'; this.events.onHover(fdi); this.invalidate() }
  }
  private listen() {
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions) => { this.canvas.addEventListener(type, fn, options); this.stops.push(() => this.canvas.removeEventListener(type, fn, options)) }
    const at = (e: PointerEvent) => { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    const spread = () => { const [a, b] = [...this.pointers.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 }
    on('pointerdown', (e) => { this.pointers.set(e.pointerId, at(e)); this.canvas.setPointerCapture(e.pointerId); if (this.pointers.size === 1) this.moved = 0; else { this.moved = 99; this.pinch = spread() } })
    on('pointermove', (e) => {
      const p = at(e), old = this.pointers.get(e.pointerId)
      this.pointer = p
      if (!old) { this.pointerDirty = true; this.invalidate(); return }
      this.pointers.set(e.pointerId, p)
      if (this.pointers.size > 1) { const d = spread(); if (this.pinch > 0) this.zoomBy(d / this.pinch); this.pinch = d; return }
      this.moved += Math.hypot(p.x - old.x, p.y - old.y)
      if (this.moved > 4) { this.canvas.style.cursor = 'grabbing'; this.events.onProbe(null, 0, 0); this.turnBy((p.x - old.x) * 0.0085, (p.y - old.y) * 0.0065) }
    })
    const end = (e: PointerEvent, click: boolean) => {
      if (!this.pointers.delete(e.pointerId)) return
      this.canvas.style.cursor = 'grab'
      if (!click || this.moved > 4) return
      this.aim(at(e))
      const h = this.hit()
      if (h) this.events.onPick(h.fdi, h.surface, !!this.hero)
    }
    on('pointerup', (e) => end(e, true)); on('pointercancel', (e) => end(e, false))
    on('pointerleave', () => { this.pointer = null; this.pointerDirty = true; this.invalidate() })
    // a plain wheel scrolls the page; it zooms with Ctrl (also the pinch of a touchpad) or in full screen
    on('wheel', (e) => { if (!e.ctrlKey && !document.fullscreenElement) return; e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.006 : 0.0014))) }, { passive: false })
    const lost = (e: Event) => { e.preventDefault(); this.events.onLost(true) }
    const back = () => { this.scene.environment = studio(this.renderer); this.events.onLost(false); this.invalidate() }
    this.canvas.addEventListener('webglcontextlost', lost); this.canvas.addEventListener('webglcontextrestored', back)
    const size = new ResizeObserver(() => this.resize()); size.observe(this.host)
    const sight = new IntersectionObserver(([e]) => { this.seen = !!e?.isIntersecting && !document.hidden; this.invalidate() }); sight.observe(this.host)
    const tab = () => { this.seen = !document.hidden; this.invalidate() }
    document.addEventListener('visibilitychange', tab)
    this.stops.push(() => { this.canvas.removeEventListener('webglcontextlost', lost); this.canvas.removeEventListener('webglcontextrestored', back); size.disconnect(); sight.disconnect(); document.removeEventListener('visibilitychange', tab) })
  }
  private resize() {
    this.width = Math.max(1, this.host.clientWidth); this.height = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(this.width, this.height, false)
    this.camera.aspect = this.width / this.height; this.camera.updateProjectionMatrix()
    this.shift(); this.refit(); this.invalidate()
  }
}
