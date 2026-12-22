import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { ToothEntry } from '@/lib/types'
import { ROWS, type Dentition } from './Odontogram'

/**
 * Stylised PROCEDURAL teeth (not anatomical scans): crown + root primitives per tooth class.
 * Selection state is shared with the 2D odontogram, which stays the accessible, authoritative view.
 */
type Kind = 'incisor' | 'canine' | 'premolar' | 'molar'
const kindOf = (n: number, dentition: Dentition): Kind => {
  const p = n % 10
  if (dentition === 'primary') return p <= 2 ? 'incisor' : p === 3 ? 'canine' : 'molar'
  return p <= 2 ? 'incisor' : p === 3 ? 'canine' : p <= 5 ? 'premolar' : 'molar'
}
// w = mesiodistal (along the arch), d = buccolingual, h = crown height. Units are arbitrary scene units.
const SIZE: Record<Kind, { w: number; d: number; h: number }> = {
  incisor: { w: 0.8, d: 0.6, h: 1.15 }, canine: { w: 0.85, d: 0.8, h: 1.3 },
  premolar: { w: 0.9, d: 0.9, h: 1.0 }, molar: { w: 1.2, d: 1.1, h: 0.9 },
}
// Crown outline as [radius factor, height factor]; occlusal/incisal edge at y=0, cervix at y=1. Revolved, then scaled to w/d.
const PROFILE: Record<Kind, Array<[number, number]>> = {
  incisor: [[0, 0.02], [0.3, 0], [0.44, 0.12], [0.5, 0.45], [0.42, 0.8], [0.3, 1]],
  canine: [[0, -0.28], [0.2, -0.12], [0.4, 0.1], [0.5, 0.45], [0.42, 0.8], [0.3, 1]],
  premolar: [[0, 0.04], [0.34, 0], [0.48, 0.12], [0.52, 0.45], [0.44, 0.8], [0.34, 1]],
  molar: [[0, 0.05], [0.42, 0], [0.52, 0.12], [0.56, 0.45], [0.48, 0.8], [0.36, 1]],
}
const ROOT_LEN: Record<Kind, number> = { incisor: 0.9, canine: 1.0, premolar: 0.9, molar: 0.8 }
const ENAMEL = new THREE.MeshStandardMaterial({ color: 0xf6f2e6, roughness: 0.35 })
const DENTIN = new THREE.MeshStandardMaterial({ color: 0xe0d3b0, roughness: 0.65 })

/** One tooth built for the UPPER jaw (occlusal plane at y=0, crown and roots extend up). The lower jaw is this tooth flipped. */
function buildTooth(kind: Kind, upper: boolean): THREE.Group {
  const s = SIZE[kind]
  const body = new THREE.Group()
  const pts = PROFILE[kind].map(([r, y]) => new THREE.Vector2(r * s.w, y * s.h))
  const crown = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), ENAMEL.clone())
  crown.scale.z = s.d / s.w
  body.add(crown)
  // cusps: two for premolars, four for molars
  const cusps: Array<[number, number]> = kind === 'molar' ? [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]] : kind === 'premolar' ? [[-0.2, 0], [0.2, 0]] : []
  for (const [cx, cz] of cusps) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(s.w * 0.2, 12, 8), ENAMEL.clone())
    c.position.set(cx * s.w, 0.02, cz * s.d); c.scale.set(1, 0.8, 1)
    body.add(c)
  }
  // roots: tapered, splayed for multi-rooted teeth (3 on upper molars, 2 on lower ones and upper premolars are kept single for simplicity)
  const rootCount = kind === 'molar' ? (upper ? 3 : 2) : 1
  const len = ROOT_LEN[kind] * s.h
  for (let i = 0; i < rootCount; i++) {
    const t = rootCount === 1 ? 0 : i / (rootCount - 1) - 0.5
    const root = new THREE.Mesh(new THREE.CylinderGeometry(s.w * 0.1, s.w * (rootCount === 1 ? 0.22 : 0.15), len, 10, 1), DENTIN.clone())
    root.position.set(t * s.w * 0.7, s.h + len / 2 - 0.05, rootCount === 3 && i === 1 ? -s.d * 0.2 : 0)
    root.rotation.z = -t * 0.3
    body.add(root)
  }
  if (!upper) body.rotation.x = Math.PI
  const g = new THREE.Group()
  g.add(body)
  return g
}

/** Position along a horseshoe: index 0..n-1 across the arch. */
function archPos(i: number, n: number, radius: number): { x: number; z: number; rot: number } {
  const a = THREE.MathUtils.lerp(-Math.PI * 0.42, Math.PI * 0.42, n === 1 ? 0.5 : i / (n - 1))
  return { x: Math.sin(a) * radius * 1.25, z: -Math.cos(a) * radius * 0.9, rot: -a }
}

export default function TeethViewer3D({ entries, selected, onSelect, dentition }: {
  entries: ToothEntry[]; selected: number | null; onSelect: (n: number) => void; dentition: Dentition
}) {
  const { t } = useTranslation()
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<{ update: (e: ToothEntry[], s: number | null) => void } | null>(null)
  const onSelectRef = useRef(onSelect)
  useEffect(() => { onSelectRef.current = onSelect })

  useEffect(() => {
    const el = host.current
    if (!el) return
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
    camera.position.set(0, 6, 13)
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    el.appendChild(renderer.domElement)
    renderer.domElement.style.display = 'block'
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7a90, 1.6))
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(4, 8, 6); scene.add(key)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true; controls.target.set(0, 0, -3)

    const { upper, lower } = ROWS[dentition]
    const radius = dentition === 'permanent' ? 5.2 : 4
    const meshes = new Map<number, THREE.Group>()
    const place = (row: number[], isUpper: boolean) => row.forEach((n, i) => {
      const t3 = buildTooth(kindOf(n, dentition), isUpper)
      const p = archPos(i, row.length, radius)
      t3.position.set(p.x, isUpper ? 0.12 : -0.12, p.z); t3.rotation.y = p.rot
      t3.traverse((o) => { o.userData.tooth = n })
      scene.add(t3); meshes.set(n, t3)
    })
    place(upper, true); place(lower, false)
    // gum band along each arch at the cervical line (decorative, not selectable)
    const gumMat = new THREE.MeshStandardMaterial({ color: 0xd9848f, roughness: 0.8 })
    for (const [row, dir] of [[upper, 1], [lower, -1]] as const) {
      const pts = Array.from({ length: 24 }, (_, k) => { const p = archPos(k, 24, radius); return new THREE.Vector3(p.x, dir * 1.3, p.z) })
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.62, 12), gumMat))
      void row
    }

    const setEmissive = (g: THREE.Group, hex: number) => g.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.material as THREE.MeshStandardMaterial).emissive.setHex(hex)
    })
    api.current = {
      update: (es, sel) => {
        const withEntries = new Set(es.filter((e) => !e.resolvedAt).map((e) => e.tooth))
        meshes.forEach((g, n) => setEmissive(g, n === sel ? 0x0d9488 : withEntries.has(n) ? 0x7a5200 : 0x000000))
      },
    }

    const ray = new THREE.Raycaster(); const ptr = new THREE.Vector2()
    let down: { x: number; y: number } | null = null
    const dom = renderer.domElement
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY } }
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return // a drag rotates, not selects
      const r = dom.getBoundingClientRect()
      ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ptr, camera)
      const hit = ray.intersectObjects([...meshes.values()], true)[0]
      const n = hit?.object.userData.tooth as number | undefined
      if (n) onSelectRef.current(n)
    }
    dom.addEventListener('pointerdown', onDown); dom.addEventListener('pointerup', onUp)

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize); ro.observe(el); resize()
    let raf = 0
    const loop = () => { controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop) }
    loop()

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose()
      dom.removeEventListener('pointerdown', onDown); dom.removeEventListener('pointerup', onUp)
      scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } })
      renderer.dispose(); dom.remove(); api.current = null
    }
  }, [dentition])

  useEffect(() => { api.current?.update(entries, selected) }, [entries, selected, dentition])

  return (
    <div>
      <div ref={host} className="h-80 w-full touch-none rounded-lg border border-line bg-surface-2" role="img" aria-label={t('chart.view3dLabel')} />
      <p className="mt-1 text-xs text-muted">{t('chart.view3dNote')}</p>
    </div>
  )
}
