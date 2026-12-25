// Callouts with leader lines over the canvas. Written straight to the DOM, because they move with every frame.
import type { Insets, Pin } from './scene'

const SVG = 'http://www.w3.org/2000/svg'
const NARROW = 520

interface Callout { group: SVGGElement; span: SVGPathElement; leader: SVGPathElement; label: HTMLElement; text: string; width: number }

export class Callouts {
  /** Text of a callout: [name, value]; null hides it. */
  describe: (id: string) => [string, string] | null = () => null
  insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 }
  private readonly host: HTMLElement
  private readonly svg = document.createElementNS(SVG, 'svg')
  private readonly items = new Map<string, Callout>()

  constructor(host: HTMLElement) {
    this.host = host
    this.svg.setAttribute('class', 'absolute inset-0 h-full w-full')
    host.append(this.svg)
  }

  draw(pins: Pin[]) {
    const live = new Set<string>(), w = this.host.clientWidth, h = this.host.clientHeight, { left, right, top, bottom } = this.insets
    // a narrow canvas has room for the values only; the panel below names them
    const shown = pins.flatMap((pin) => { const text = this.describe(pin.id); return text ? [{ pin, text, x: (pin.from[0] + pin.to[0]) / 2, y: (pin.from[1] + pin.to[1]) / 2 }] : [] })
    const centre = left + (w - left - right) / 2, narrow = w < NARROW, gap = narrow ? 28 : 44
    for (const side of [-1, 1]) {
      const column = shown.filter((s) => (s.x >= centre ? 1 : -1) === side).sort((a, b) => a.y - b.y)
      const reach = Math.max(0, ...column.map((s) => (s.x - centre) * side)) + 46
      let next = top + 20
      column.forEach((s, i) => {
        const c = this.item(s.pin.id), words = narrow ? [s.text[1]] : s.text, text = words.join('\n')
        live.add(s.pin.id)
        if (c.text !== text) { c.text = text; c.label.replaceChildren(...words.map((t, k) => { const value = k === words.length - 1, e = document.createElement(value ? 'strong' : 'span'); e.className = value ? 'block text-sm tabular-nums text-white' : 'block text-[11px] text-muted'; e.textContent = t; return e })); c.width = c.label.offsetWidth }
        // keep the column in the free part, one label under another
        const room = h - bottom - 20 - (column.length - 1 - i) * gap, y = Math.max(next, Math.min(room, s.y))
        next = y + gap
        const edge = side > 0 ? Math.min(centre + reach, w - right - c.width - 10) : Math.max(centre - reach, left + c.width + 10)
        c.label.style.transform = `translate(${side > 0 ? edge : edge - c.width}px, ${y}px) translateY(-50%)`
        const [ax, ay] = s.pin.from, [bx, by] = s.pin.to, long = Math.hypot(bx - ax, by - ay), nx = long ? ((by - ay) / long) * 4 : 0, ny = long ? (-(bx - ax) / long) * 4 : 0
        c.span.setAttribute('d', long > 1 ? `M${ax - nx} ${ay - ny}L${ax + nx} ${ay + ny}M${ax} ${ay}L${bx} ${by}M${bx - nx} ${by - ny}L${bx + nx} ${by + ny}` : `M${ax - 3} ${ay}a3 3 0 1 0 6 0a3 3 0 1 0-6 0`)
        c.leader.setAttribute('d', `M${s.x} ${s.y}L${edge - side * 18} ${y}H${edge - side * 5}`)
        c.group.style.opacity = c.label.style.opacity = String(s.pin.alpha)
      })
    }
    for (const [id, c] of this.items) if (!live.has(id)) { c.group.remove(); c.label.remove(); this.items.delete(id) }
  }
  private item(id: string): Callout {
    const old = this.items.get(id)
    if (old) return old
    const path = (stroke: string, width: string) => { const p = document.createElementNS(SVG, 'path'); p.setAttribute('fill', 'none'); p.setAttribute('stroke', stroke); p.setAttribute('stroke-width', width); return p }
    const group = document.createElementNS(SVG, 'g'), leader = path('#7ff3e4', '1'), span = path('#ffffff', '2'), label = document.createElement('div')
    leader.setAttribute('stroke-opacity', '0.65')
    label.className = 'absolute left-0 top-0 whitespace-nowrap rounded-md border border-white/10 bg-[#06121f]/80 px-2 py-1 leading-tight'
    group.append(leader, span); this.svg.append(group); this.host.append(label)
    const made = { group, span, leader, label, text: '', width: 0 }
    this.items.set(id, made)
    return made
  }
  dispose() { this.svg.remove(); this.items.forEach((c) => c.label.remove()); this.items.clear() }
}
