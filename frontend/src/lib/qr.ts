/**
 * QR Code Model 2 encoder (ISO/IEC 18004): byte mode, error correction level M, versions 1-40.
 * It runs in the browser only, so a secret such as an otpauth URI never leaves the page.
 */

/** Error correction codewords per block at level M, indexed by version. */
const ECC_PER_BLOCK = [
  0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26,
  26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
]
/** Number of error correction blocks at level M, indexed by version. */
const BLOCKS = [
  0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16,
  17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49,
]

export interface QrCode {
  version: number
  /** Modules per side, without the quiet zone. */
  size: number
  mask: number
  /** `modules[y][x]`, true is a dark module. */
  modules: boolean[][]
}

/** Modules left for data and error correction once every function pattern is placed. */
function rawModuleCount(version: number): number {
  let result = (16 * version + 128) * version + 64
  if (version >= 2) {
    const n = Math.floor(version / 7) + 2
    result -= (25 * n - 10) * n - 55
    if (version >= 7) result -= 36
  }
  return result
}

export function dataCodewordCount(version: number): number {
  return Math.floor(rawModuleCount(version) / 8) - ECC_PER_BLOCK[version]! * BLOCKS[version]!
}

/** Product in GF(2^8) modulo x^8 + x^4 + x^3 + x^2 + 1. */
function multiply(x: number, y: number): number {
  let z = 0
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d)
    z ^= ((y >>> i) & 1) * x
  }
  return z
}

/** Coefficients of the Reed-Solomon generator polynomial, highest power first, leading 1 omitted. */
function generator(degree: number): number[] {
  const result = new Array<number>(degree).fill(0)
  result[degree - 1] = 1
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = multiply(result[j]!, root) ^ (result[j + 1] ?? 0)
    }
    root = multiply(root, 2)
  }
  return result
}

export function reedSolomonRemainder(data: readonly number[], degree: number): number[] {
  const divisor = generator(degree)
  const result = new Array<number>(degree).fill(0)
  for (const byte of data) {
    const factor = byte ^ result.shift()!
    result.push(0)
    divisor.forEach((coefficient, i) => { result[i] = result[i]! ^ multiply(coefficient, factor) })
  }
  return result
}

const countBits = (version: number) => (version <= 9 ? 8 : 16)

/** Smallest version that holds `length` bytes. */
function chooseVersion(length: number): number {
  for (let version = 1; version <= 40; version++) {
    if (4 + countBits(version) + length * 8 <= dataCodewordCount(version) * 8) return version
  }
  throw new RangeError('Text is too long for a QR code.')
}

/** Mode indicator, length, data, terminator and padding. */
export function byteModeCodewords(bytes: Uint8Array, version: number): number[] {
  const capacity = dataCodewordCount(version) * 8
  const bits: number[] = []
  const append = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1)
  }
  append(0b0100, 4)
  append(bytes.length, countBits(version))
  for (const byte of bytes) append(byte, 8)
  append(0, Math.min(4, capacity - bits.length))
  append(0, (8 - (bits.length % 8)) % 8)
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) append(pad, 8)

  const codewords = new Array<number>(bits.length / 8).fill(0)
  bits.forEach((bit, i) => { codewords[i >>> 3] = codewords[i >>> 3]! | (bit << (7 - (i & 7))) })
  return codewords
}

/** Splits data into blocks, adds error correction to each and interleaves them. */
function interleave(data: number[], version: number): number[] {
  const blockCount = BLOCKS[version]!
  const eccLength = ECC_PER_BLOCK[version]!
  const total = Math.floor(rawModuleCount(version) / 8)
  const shortBlocks = blockCount - (total % blockCount)
  const shortDataLength = Math.floor(total / blockCount) - eccLength

  const blocks: { data: number[]; ecc: number[] }[] = []
  for (let i = 0, offset = 0; i < blockCount; i++) {
    const length = shortDataLength + (i < shortBlocks ? 0 : 1)
    const chunk = data.slice(offset, offset + length)
    offset += length
    blocks.push({ data: chunk, ecc: reedSolomonRemainder(chunk, eccLength) })
  }

  const result: number[] = []
  for (let i = 0; i <= shortDataLength; i++) {
    for (const block of blocks) if (i < block.data.length) result.push(block.data[i]!)
  }
  for (let i = 0; i < eccLength; i++) for (const block of blocks) result.push(block.ecc[i]!)
  return result
}

export function alignmentPositions(version: number): number[] {
  if (version === 1) return []
  const count = Math.floor(version / 7) + 2
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2
  const result = [6]
  for (let pos = version * 4 + 10; result.length < count; pos -= step) result.splice(1, 0, pos)
  return result
}

/** 15-bit format information for level M (its indicator is 00) and the given mask. */
export function formatBits(mask: number): number {
  let remainder = mask
  for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537)
  return ((mask << 10) | remainder) ^ 0x5412
}

/** 18-bit version information, used from version 7 up. */
export function versionBits(version: number): number {
  let remainder = version
  for (let i = 0; i < 12; i++) remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25)
  return (version << 12) | remainder
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]

/** Mask penalty of the specification: runs, 2x2 blocks, finder look-alikes and dark/light balance. */
function penalty(modules: boolean[][]): number {
  const size = modules.length
  let score = 0
  let dark = 0
  for (let i = 0; i < size; i++) {
    const row = modules[i]!.map((m) => (m ? '1' : '0')).join('')
    const column = modules.map((r) => (r[i] ? '1' : '0')).join('')
    for (const line of [row, column]) {
      for (const run of line.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2
      const padded = `0000${line}0000`
      for (let at = 0; at + 11 <= padded.length; at++) {
        const part = padded.slice(at, at + 11)
        if (part === '10111010000' || part === '00001011101') score += 40
      }
    }
    dark += modules[i]!.filter(Boolean).length
  }
  for (let y = 0; y + 1 < size; y++) {
    for (let x = 0; x + 1 < size; x++) {
      const color = modules[y]![x]
      if (color === modules[y]![x + 1] && color === modules[y + 1]![x] && color === modules[y + 1]![x + 1]) score += 3
    }
  }
  const total = size * size
  return score + (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10
}

export function encodeQr(text: string): QrCode {
  const bytes = new TextEncoder().encode(text)
  const version = chooseVersion(bytes.length)
  const size = version * 4 + 17
  const codewords = interleave(byteModeCodewords(bytes, version), version)

  const grid = () => Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const modules = grid()
  const reserved = grid()
  const set = (x: number, y: number, dark: boolean) => {
    modules[y]![x] = dark
    reserved[y]![x] = true
  }

  const drawFormat = (mask: number) => {
    const bits = formatBits(mask)
    const bit = (i: number) => ((bits >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) set(8, i, bit(i))
    set(8, 7, bit(6))
    set(8, 8, bit(7))
    set(7, 8, bit(8))
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i))
    set(8, size - 8, true)
  }

  // Timing patterns, then finders (with separators), alignment, format and version areas.
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0)
    set(i, 6, i % 2 === 0)
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const distance = Math.max(Math.abs(dx), Math.abs(dy))
        const x = cx + dx
        const y = cy + dy
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, distance !== 2 && distance !== 4)
      }
    }
  }
  const positions = alignmentPositions(version)
  const last = positions.length - 1
  positions.forEach((px, i) => positions.forEach((py, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) set(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
    }
  }))
  drawFormat(0)
  if (version >= 7) {
    const bits = versionBits(version)
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1
      const a = size - 11 + (i % 3)
      const b = Math.floor(i / 3)
      set(a, b, dark)
      set(b, a, dark)
    }
  }

  // Data in two-module columns, right to left, alternating upwards and downwards.
  let index = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let step = 0; step < size; step++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step
        if (!reserved[y]![x] && index < codewords.length * 8) {
          modules[y]![x] = ((codewords[index >>> 3]! >>> (7 - (index & 7))) & 1) === 1
          index++
        }
      }
    }
  }

  /** XOR, so applying the same mask twice restores the data. */
  const applyMask = (mask: number) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!reserved[y]![x] && MASKS[mask]!(x, y)) modules[y]![x] = !modules[y]![x]
      }
    }
  }

  let best = 0
  let bestScore = Number.POSITIVE_INFINITY
  for (let mask = 0; mask < MASKS.length; mask++) {
    applyMask(mask)
    drawFormat(mask)
    const score = penalty(modules)
    if (score < bestScore) {
      best = mask
      bestScore = score
    }
    applyMask(mask)
  }
  applyMask(best)
  drawFormat(best)

  return { version, size, mask: best, modules }
}

/** One SVG path with a unit square per dark module, shifted by the quiet zone. */
export function qrSvgPath(modules: boolean[][], quietZone = 4): string {
  let path = ''
  modules.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) path += `M${x + quietZone} ${y + quietZone}h1v1h-1z`
  }))
  return path
}
