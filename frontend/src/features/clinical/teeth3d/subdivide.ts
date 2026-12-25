// Shared by the viewer and by the offline asset builder (tools/teeth3d), so lengths and volumes are taken from the
// very surface the user sees. Keep it free of imports and of syntax that Node cannot strip.

/** One Loop subdivision step of a closed triangle mesh, reusable for every attribute with the same topology. */
export interface Stencil { index: Uint32Array; vertices: number; edges: Uint32Array; start: Uint32Array; ring: Uint32Array }

export function stencil(index: ArrayLike<number>, vertices: number): Stencil {
  const ids = new Map<number, number>(), edges: number[] = [], out = new Uint32Array(index.length * 4), rings: number[][] = Array.from({ length: vertices }, () => [])
  const edge = (a: number, b: number, opposite: number) => {
    const key = a < b ? a * 65536 + b : b * 65536 + a, known = ids.get(key)
    if (known !== undefined) { edges[known * 4 + 3] = opposite; return vertices + known }
    const id = ids.size
    ids.set(key, id); edges.push(a, b, opposite, opposite)
    rings[a]!.push(b); rings[b]!.push(a)
    return vertices + id
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i]!, b = index[i + 1]!, c = index[i + 2]!, ab = edge(a, b, c), bc = edge(b, c, a), ca = edge(c, a, b)
    out.set([a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca], i * 4)
  }
  const start = new Uint32Array(vertices + 1)
  rings.forEach((r, i) => { start[i + 1] = start[i]! + r.length })
  return { index: out, vertices, edges: Uint32Array.from(edges), start, ring: Uint32Array.from(rings.flat()) }
}

export function subdivide(data: Float32Array, size: number, s: Stencil): Float32Array {
  const count = s.edges.length / 4, out = new Float32Array((s.vertices + count) * size)
  for (let v = 0; v < s.vertices; v++) {
    const from = s.start[v]!, to = s.start[v + 1]!, n = to - from
    const beta = n === 3 ? 3 / 16 : (5 / 8 - (3 / 8 + Math.cos((2 * Math.PI) / n) / 4) ** 2) / n
    for (let c = 0; c < size; c++) {
      let sum = 0
      for (let k = from; k < to; k++) sum += data[s.ring[k]! * size + c]!
      out[v * size + c] = data[v * size + c]! * (1 - n * beta) + beta * sum
    }
  }
  for (let e = 0; e < count; e++) {
    const a = s.edges[e * 4]! * size, b = s.edges[e * 4 + 1]! * size, l = s.edges[e * 4 + 2]! * size, r = s.edges[e * 4 + 3]! * size, o = (s.vertices + e) * size
    for (let c = 0; c < size; c++) out[o + c] = 0.375 * (data[a + c]! + data[b + c]!) + 0.125 * (data[l + c]! + data[r + c]!)
  }
  return out
}
