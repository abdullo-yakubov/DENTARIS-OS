import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { snapStart, type Span } from './grid'

export interface Draggable extends Span { id: string; column: string }
export interface DragState { id: string; column: string; start: number; end: number }

interface Origin { item: Draggable; x: number; y: number; grab: number; active: boolean }

const THRESHOLD = 5

/** Pointer-events dragging of a grid block; snaps to slots and reports the drop once. */
export function useDragMove({ range, slot, pxPerMinute, onDrop }: {
  range: Span; slot: number; pxPerMinute: number; onDrop: (id: string, column: string, start: number) => void
}) {
  const columns = useRef(new Map<string, HTMLElement>())
  const origin = useRef<Origin | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)

  const cancel = () => { origin.current = null; setDrag(null) }
  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { origin.current = null; setDrag(null) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dragging])

  const target = (e: PointerEvent, o: Origin): DragState => {
    let column = o.item.column
    for (const [key, el] of columns.current) {
      const r = el.getBoundingClientRect()
      if (e.clientX >= r.left && e.clientX < r.right) { column = key; break }
    }
    const top = columns.current.get(column)?.getBoundingClientRect().top ?? 0
    const duration = o.item.end - o.item.start
    const start = snapStart(range.start + (e.clientY - top) / pxPerMinute - o.grab, duration, range, slot)
    return { id: o.item.id, column, start, end: start + duration }
  }

  return {
    drag,
    columnRef: (key: string) => (el: HTMLElement | null) => { if (el) columns.current.set(key, el); else columns.current.delete(key) },
    handlers: (item: Draggable, enabled: boolean) => enabled ? {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        // Touch drags only from the handle, so that the grid stays scrollable.
        const el = e.target as HTMLElement
        const handle = el.closest('[data-drag-handle]')
        if (e.button !== 0 || (e.pointerType === 'touch' && !handle) || (!handle && el.closest('[data-no-drag]'))) return
        const column = columns.current.get(item.column)
        if (!column) return
        const pointerMinute = range.start + (e.clientY - column.getBoundingClientRect().top) / pxPerMinute
        origin.current = { item, x: e.clientX, y: e.clientY, grab: pointerMinute - item.start, active: false }
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const o = origin.current
        if (!o || o.item.id !== item.id) return
        // Released outside the card before the drag began: no pointerup reached us.
        if (e.buttons === 0) { cancel(); return }
        if (!o.active) {
          if (Math.hypot(e.clientX - o.x, e.clientY - o.y) < THRESHOLD) return
          o.active = true
          // Captured only once a drag starts, so that a plain click still reaches the button.
          e.currentTarget.setPointerCapture(e.pointerId)
        }
        setDrag(target(e, o))
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        const o = origin.current
        if (!o) return
        cancel()
        if (!o.active) return
        const t = target(e, o)
        if (t.start !== o.item.start || t.column !== o.item.column) onDrop(t.id, t.column, t.start)
      },
      onPointerCancel: cancel,
    } : {},
  }
}
