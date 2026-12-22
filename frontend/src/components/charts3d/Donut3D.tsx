import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { createStage, easeOutCubic, reducedMotion } from './stage'

export interface Slice { label: string; value: number; color: string }

/** Extruded 3D donut (three.js): slices rise in sequence, hover lifts a slice. Legend + sr-only table are the accessible equivalents. */
export function Donut3D({ slices, ariaLabel, center }: { slices: Slice[]; ariaLabel: string; center?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [noGl, setNoGl] = useState(false)
  const total = slices.reduce((a, s) => a + s.value, 0)

  useEffect(() => {
    const el = host.current
    if (!el || total === 0) return
    const stage = createStage(el)
    if (!stage) { setNoGl(true); return }
    const { scene, camera, renderer, controls } = stage
    const R = 2.2, r = 1.25, depth = 0.7
    const meshes: Array<{ m: THREE.Mesh; mid: number }> = []
    let a0 = Math.PI / 2
    slices.forEach((s, i) => {
      if (s.value <= 0) return
      const a1 = a0 - (s.value / total) * Math.PI * 2
      const lo = Math.min(a0, a1) + 0.012, hi = Math.max(a0, a1) - 0.012
      const shape = new THREE.Shape(); shape.absarc(0, 0, R, lo, hi, false); shape.absarc(0, 0, r, hi, lo, true); shape.closePath()
      const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3, curveSegments: 40 })
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.4, metalness: 0.1 }))
      m.userData.index = i; m.rotation.x = -Math.PI / 2; m.scale.z = reducedMotion() ? 1 : 0.001
      scene.add(m); meshes.push({ m, mid: (a0 + a1) / 2 }); a0 = a1
    })
    camera.position.set(0, 5.6, 5.4); controls.target.set(0, 0.3, 0); controls.minPolarAngle = 0.3
    stage.onFrame((ms) => meshes.forEach(({ m }, n) => { m.scale.z = reducedMotion() ? 1 : Math.max(easeOutCubic(Math.min(Math.max((ms - n * 110) / 700, 0), 1)), 0.001) }))

    const ray = new THREE.Raycaster(), mouse = new THREE.Vector2()
    const move = (e: PointerEvent) => {
      const b = renderer.domElement.getBoundingClientRect()
      mouse.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1)
      ray.setFromCamera(mouse, camera)
      const hit = ray.intersectObjects(meshes.map((x) => x.m))[0]
      const idx = hit ? (hit.object.userData.index as number) : null
      meshes.forEach(({ m, mid }) => {
        const on = m.userData.index === idx
        m.position.set(on ? Math.cos(mid) * 0.18 : 0, 0, on ? -Math.sin(mid) * 0.18 : 0)
      })
      setHover(idx)
    }
    const leave = () => { meshes.forEach(({ m }) => m.position.set(0, 0, 0)); setHover(null) }
    renderer.domElement.addEventListener('pointermove', move); renderer.domElement.addEventListener('pointerleave', leave)
    return () => { renderer.domElement.removeEventListener('pointermove', move); renderer.domElement.removeEventListener('pointerleave', leave); stage.dispose() }
  }, [slices, total])

  const shown = hover !== null ? slices[hover] : null
  return (
    <div className="relative">
      <div ref={host} className="h-56 w-full cursor-grab touch-pan-y active:cursor-grabbing" role="img" aria-label={ariaLabel} />
      {noGl && <p className="absolute inset-0 grid place-items-center text-sm text-muted">3D unavailable (WebGL)</p>}
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div><p className="text-2xl font-semibold tabular-nums">{shown ? shown.value : total}</p><p className="text-xs text-muted">{shown ? shown.label : center}</p></div>
      </div>
      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">{slices.map((s, i) => (
        <li key={s.label} className={`flex items-center gap-1.5 ${hover === i ? 'font-semibold' : 'text-muted'}`}><span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.label}<span className="ml-auto tabular-nums">{s.value}</span></li>))}</ul>
    </div>
  )
}
