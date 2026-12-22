import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

export interface Stage {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer; controls: OrbitControls
  /** Called every frame with elapsed ms since the stage started. */
  onFrame: (fn: (ms: number) => void) => void
  dispose: () => void
}

/** Shared WebGL stage for the 3D charts: lights, constrained orbit controls (zoom off so the page still scrolls), resize + visibility aware loop. Returns null when WebGL is unavailable. */
export function createStage(host: HTMLElement): Stage | null {
  let renderer: THREE.WebGLRenderer
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }) } catch { return null }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.domElement.style.display = 'block'
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
  scene.add(new THREE.HemisphereLight(0xffffff, 0x486078, 1.15))
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(5, 9, 6); scene.add(key)
  const rim = new THREE.DirectionalLight(0x6aa6f5, 0.7); rim.position.set(-6, 4, -5); scene.add(rim)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true
  controls.minPolarAngle = 0.45; controls.maxPolarAngle = 1.35
  controls.autoRotate = !reducedMotion(); controls.autoRotateSpeed = 0.7
  controls.addEventListener('start', () => { controls.autoRotate = false })

  const frames: Array<(ms: number) => void> = []
  const resize = () => {
    const w = Math.max(host.clientWidth, 1), h = Math.max(host.clientHeight, 1)
    renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'
    camera.aspect = w / h; camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize); ro.observe(host); resize()

  let raf = 0, visible = true
  const t0 = performance.now()
  const loop = () => {
    raf = requestAnimationFrame(loop)
    if (!visible || document.hidden) return
    const ms = performance.now() - t0
    frames.forEach((f) => f(ms))
    controls.update(); renderer.render(scene, camera)
  }
  const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting }); io.observe(host)
  loop()

  return {
    scene, camera, renderer, controls, onFrame: (fn) => frames.push(fn),
    dispose: () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); controls.dispose()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        const mat = m.material as THREE.Material | THREE.Material[] | undefined
        ;(Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => { (x as THREE.SpriteMaterial).map?.dispose(); x.dispose() })
      })
      renderer.dispose(); renderer.domElement.remove()
    },
  }
}

export function textSprite(text: string, color: string, scale = 1): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64
  const g = c.getContext('2d')!
  g.font = '600 30px Inter, Segoe UI, sans-serif'; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 32)
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }))
  s.scale.set(2 * scale, 0.5 * scale, 1)
  return s
}
