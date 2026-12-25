/** Pure geometry of the day grid. All values are wall-clock minutes from the shown date's midnight. */

export interface Span { start: number; end: number }
export interface Lane { lane: number; lanes: number }

/** Working hours, widened by whole slots so that every visit is visible. */
export function gridRange(work: Span, visits: Span[], slot: number): Span {
  const earliest = Math.min(work.start, ...visits.map((v) => v.start))
  const latest = Math.max(work.end, ...visits.map((v) => v.end))
  return {
    start: work.start - Math.ceil((work.start - earliest) / slot) * slot,
    end: work.start + Math.ceil((latest - work.start) / slot) * slot,
  }
}

export function slotStarts(range: Span, slot: number): number[] {
  const out: number[] = []
  for (let m = range.start; m < range.end; m += slot) out.push(m)
  return out
}

/** Side-by-side placement of overlapping items; each cluster of overlaps shares one lane count. */
export function overlapLanes<T extends Span & { id: string }>(items: T[]): Map<string, Lane> {
  const result = new Map<string, Lane>()
  let cluster: Array<{ id: string; lane: number }> = []
  let ends: number[] = []
  let clusterEnd = -Infinity
  const flush = () => {
    for (const c of cluster) result.set(c.id, { lane: c.lane, lanes: ends.length })
    cluster = []; ends = []
  }
  for (const item of [...items].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (item.start >= clusterEnd) { flush(); clusterEnd = -Infinity }
    let lane = ends.findIndex((end) => end <= item.start)
    if (lane < 0) lane = ends.length
    ends[lane] = item.end
    clusterEnd = Math.max(clusterEnd, item.end)
    cluster.push({ id: item.id, lane })
  }
  flush()
  return result
}

/** Snap a dragged start to the slot grid and keep the visit inside the grid. */
export function snapStart(minutes: number, duration: number, range: Span, slot: number) {
  const snapped = range.start + Math.round((minutes - range.start) / slot) * slot
  const last = range.start + Math.max(0, Math.floor((range.end - duration - range.start) / slot)) * slot
  return Math.min(Math.max(snapped, range.start), last)
}
