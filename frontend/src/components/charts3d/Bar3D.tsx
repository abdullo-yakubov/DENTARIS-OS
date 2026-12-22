import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { useTheme } from '@/lib/theme'
import { createStage, easeOutCubic, reducedMotion, textSprite } from './stage'

export interface Bar3DSeries { name: string; color: string; values: number[] }
interface Tip { x: number; y: number; text: string }

/** Grouped 3D bar chart (three.js). Drag to rotate; hover for values. The sr-only table is the accessible equivalent. */
export function Bar3D({ labels, series, ariaLabel, format }: { labels: string[]; series: Bar3DSeries[]; ariaLabel: string; format: (n: number) => string }) {
  const host = useRef<HTMLDivElement>(null)
  const { resolved } = useTheme()
  const [tip, setTip] = useState<Tip | null>(null)
  const [noGl, setNoGl] = useState(false)

  useEffect(() => {
    const el = host.current
    if (!el) return
    const stage = createStage(el)
    if (!stage) { setNoGl(true); return }
    const { scene, camera, renderer, controls } = stage
    const dark = resolved === 'dark'
    const max = Math.max(1, ...series.flatMap((s) => s.values))
    const H = 3.6, gap = 1.25, bw = 0.5
    const width = (labels.length - 1) * gap, depth = series.length * 0.62
    const bars: Array<{ mesh: THREE.Mesh; target: number; text: string }> = []

    const floor = new THREE.GridHelper(Math.max(width + 3, 8), Math.max(Math.round(width + 3), 8), dark ? 0x35557f : 0xb9cadb, dark ? 0x22406a : 0xd6e2ec)
    floor.position.y = -0.001; scene.add(floor)
    const root = new THREE.Group(); root.position.set(-width / 2, 0, -depth / 2 + 0.3); scene.add(root)

    labels.forEach((label, i) => {
      series.forEach((s, j) => {
        const h = Math.max((s.values[i] ?? 0) / max * H, 0.02)
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, 1, bw), new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.35, metalness: 0.15 }))
        m.position.set(i * gap, 0, j * 0.62); m.scale.y = reducedMotion() ? h : 0.001
        root.add(m); bars.push({ mesh: m, target: h, text: `${s.name} · ${label}: ${format(s.values[i] ?? 0)}` })
      })
      const sp = textSprite(label, dark ? '#9bb0c8' : '#526580', 0.9); sp.position.set(i * gap, 0.05, depth + 0.55); root.add(sp)
    })
    camera.position.set(0, 5.2, Math.max(9, width * 0.9 + 6)); controls.target.set(0, 1.4, 0)

    stage.onFrame((ms) => {
      bars.forEach((b, n) => {
        const t = reducedMotion() ? 1 : easeOutCubic(Math.min(Math.max((ms - n * 35) / 800, 0), 1))
        b.mesh.scale.y = Math.max(b.target * t, 0.001); b.mesh.position.y = b.mesh.scale.y / 2
      })
    })

    const ray = new THREE.Raycaster(), mouse = new THREE.Vector2()
    const move = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect()
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(mouse, camera)
      const hit = ray.intersectObjects(bars.map((b) => b.mesh))[0]
      const b = hit && bars.find((x) => x.mesh === hit.object)
      bars.forEach((x) => (x.mesh.material as THREE.MeshStandardMaterial).emissive.set(x === b ? 0x333333 : 0x000000))
      setTip(b ? { x: e.clientX - r.left, y: e.clientY - r.top, text: b.text } : null)
    }
    const leave = () => setTip(null)
    renderer.domElement.addEventListener('pointermove', move); renderer.domElement.addEventListener('pointerleave', leave)
    return () => { renderer.domElement.removeEventListener('pointermove', move); renderer.domElement.removeEventListener('pointerleave', leave); stage.dispose() }
  }, [labels, series, resolved, format])

  return (
    <div className="relative">
      <div ref={host} className="h-72 w-full cursor-grab touch-pan-y active:cursor-grabbing" role="img" aria-label={ariaLabel} />
      {noGl && <p className="absolute inset-0 grid place-items-center text-sm text-muted">3D unavailable (WebGL)</p>}
      {tip && <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md bg-navy-900/95 px-2 py-1 text-xs text-white shadow-lg" style={{ left: tip.x, top: tip.y - 8 }}>{tip.text}</div>}
      <ul className="mt-2 flex flex-wrap gap-4 text-xs text-muted">{series.map((s) => <li key={s.name} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}</li>)}</ul>
      <table className="sr-only"><caption>{ariaLabel}</caption><thead><tr><th>#</th>{series.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead>
        <tbody>{labels.map((l, i) => <tr key={l}><th>{l}</th>{series.map((s) => <td key={s.name}>{format(s.values[i] ?? 0)}</td>)}</tr>)}</tbody></table>
    </div>
  )
}
