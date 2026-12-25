import { describe, expect, it } from 'vitest'
import {
  alignmentPositions, byteModeCodewords, dataCodewordCount, encodeQr, formatBits, qrSvgPath, reedSolomonRemainder, versionBits,
  type QrCode,
} from './qr'

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]

/** Where a symbol of this version keeps its function patterns, worked out from the geometry alone. */
function isFunctionModule(version: number, size: number, x: number, y: number): boolean {
  if (x === 6 || y === 6) return true
  if ((x <= 8 && y <= 8) || (x >= size - 8 && y <= 8) || (x <= 8 && y >= size - 8)) return true
  if (version >= 7 && ((x >= size - 11 && y <= 5) || (y >= size - 11 && x <= 5))) return true
  const p = alignmentPositions(version)
  const last = p.length - 1
  return p.some((px, i) => p.some((py, j) =>
    !((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) && Math.abs(x - px) <= 2 && Math.abs(y - py) <= 2))
}

/** Reads the interleaved codewords back from the matrix, the way a scanner does after finding the symbol. */
function readCodewords({ version, size, mask, modules }: QrCode): number[] {
  const bits: number[] = []
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let step = 0; step < size; step++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step
        if (!isFunctionModule(version, size, x, y)) bits.push(modules[y]![x] !== MASKS[mask]!(x, y) ? 1 : 0)
      }
    }
  }
  const out: number[] = []
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0))
  return out
}

/** The format information next to the top-left finder, most significant bit first. */
function readFormat({ modules }: QrCode): number {
  const cells: [number, number][] = [
    [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  ]
  return cells.reduce((acc, [x, y]) => (acc << 1) | (modules[y]![x] ? 1 : 0), 0)
}

/** De-interleaves the blocks (some are one codeword longer), checks their error correction and decodes the bytes. */
function decode(qr: QrCode, blocks: number, eccLength: number): string {
  const all = readCodewords(qr)
  const total = dataCodewordCount(qr.version)
  const shortLength = Math.floor(total / blocks)
  const chunks = Array.from({ length: blocks }, () => [] as number[])
  let at = 0
  for (let i = 0; i <= shortLength; i++) {
    chunks.forEach((chunk, b) => { if (i < shortLength || b >= blocks - (total % blocks)) chunk.push(all[at++]!) })
  }
  chunks.forEach((chunk, b) => {
    const ecc = Array.from({ length: eccLength }, (_, i) => all[total + i * blocks + b]!)
    expect(reedSolomonRemainder(chunk, eccLength)).toEqual(ecc)
  })
  const data = chunks.flat()
  const bits = data.map((d) => d.toString(2).padStart(8, '0')).join('')
  expect(bits.slice(0, 4)).toBe('0100')
  const countLength = qr.version <= 9 ? 8 : 16
  const length = parseInt(bits.slice(4, 4 + countLength), 2)
  const bytes = Array.from({ length }, (_, i) => parseInt(bits.slice(4 + countLength + i * 8, 12 + countLength + i * 8), 2))
  return new TextDecoder().decode(new Uint8Array(bytes))
}

describe('QR tables and codes against the specification', () => {
  it('computes the Reed-Solomon codewords of the published 1-M example', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17]
    expect(reedSolomonRemainder(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23])
  })

  it('produces the format information strings of level M', () => {
    expect(Array.from({ length: 8 }, (_, m) => formatBits(m).toString(2).padStart(15, '0'))).toEqual([
      '101010000010010', '101000100100101', '101111001111100', '101101101001011',
      '100010111111001', '100000011001110', '100111110010111', '100101010100000',
    ])
  })

  it('produces the version information values', () => {
    expect([7, 8, 9, 10, 40].map(versionBits)).toEqual([0x07c94, 0x085bc, 0x09a99, 0x0a4d3, 0x28c69])
  })

  it('knows the data capacity per version', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 40].map(dataCodewordCount)).toEqual([16, 28, 44, 64, 86, 108, 124, 154, 182, 216, 2334])
  })

  it('places alignment patterns', () => {
    expect(alignmentPositions(1)).toEqual([])
    expect(alignmentPositions(2)).toEqual([6, 18])
    expect(alignmentPositions(7)).toEqual([6, 22, 38])
    expect(alignmentPositions(32)).toEqual([6, 34, 60, 86, 112, 138])
    expect(alignmentPositions(40)).toEqual([6, 30, 58, 86, 114, 142, 170])
  })

  it('builds the byte mode bit stream with terminator and padding', () => {
    expect(byteModeCodewords(new TextEncoder().encode('hello'), 1))
      .toEqual([0x40, 0x56, 0x86, 0x56, 0xc6, 0xc6, 0xf0, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec])
  })
})

describe('encodeQr', () => {
  it('chooses the smallest version by byte length', () => {
    expect(encodeQr('a'.repeat(14)).version).toBe(1)
    expect(encodeQr('a'.repeat(15)).version).toBe(2)
    expect(encodeQr('a'.repeat(213)).version).toBe(10)
    expect(encodeQr('a'.repeat(214)).version).toBe(11)
    expect(encodeQr('a'.repeat(2331)).version).toBe(40)
    expect(() => encodeQr('a'.repeat(2332))).toThrow(RangeError)
  })

  it('draws the finder, timing and dark modules', () => {
    const { size, modules } = encodeQr('hello')
    expect(size).toBe(21)
    expect(modules[0]!.slice(0, 8)).toEqual([true, true, true, true, true, true, true, false])
    expect(modules[1]!.slice(0, 7)).toEqual([true, false, false, false, false, false, true])
    expect(modules[6]!.slice(8, 13)).toEqual([true, false, true, false, true])
    expect(modules[size - 8]![8]).toBe(true)
  })

  it.each([
    // text, version, blocks, error correction codewords per block
    ['hello', 1, 1, 10],
    ['otpauth://totp/a%40b.tj?secret=JBSWY3DPEHPK3PXP', 4, 2, 18],
    ['otpauth://totp/' + 'x'.repeat(105), 7, 4, 18],
    ['Ҳифзи дуқабата ' + 'y'.repeat(170), 10, 5, 26],
  ] as const)('can be read back: %s', (text, version, blocks, ecc) => {
    const qr = encodeQr(text)
    expect(qr.version).toBe(version)
    expect(readFormat(qr)).toBe(formatBits(qr.mask))
    expect(decode(qr, blocks, ecc)).toBe(text)
  })

  it('renders one square per dark module inside the quiet zone', () => {
    expect(qrSvgPath([[true, false], [false, true]])).toBe('M4 4h1v1h-1zM5 5h1v1h-1z')
  })
})
