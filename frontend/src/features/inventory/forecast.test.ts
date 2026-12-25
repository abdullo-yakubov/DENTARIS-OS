import { describe, expect, it } from 'vitest'
import { awaitsFirstReceipt, daysUntil, expiringItems, groupOrder, orderText, type Forecast } from './forecast'

const row = (over: Partial<Forecast>): Forecast => ({
  itemId: over.name ?? 'i', name: 'Item', unit: 'pcs', onHand: 1, minQuantity: 0, usedLast90Days: 0, dailyUse: null,
  daysLeft: null, suggestedOrder: null, expiringQuantity: 0, nearestExpiry: null, status: 'ok', ...over,
})

describe('order list', () => {
  const rows = [row({ name: 'soon', status: 'order_soon' }), row({ name: 'now', status: 'order_now' }), row({ name: 'out', status: 'out' }), row({ name: 'fine' })]

  it('groups by urgency, most urgent first, and leaves "soon" out unless asked', () => {
    expect(groupOrder(rows, false).map((g) => g.status)).toEqual(['out', 'order_now'])
    expect(groupOrder(rows, true).map((g) => g.status)).toEqual(['out', 'order_now', 'order_soon'])
    expect(groupOrder([row({})], true)).toEqual([])
  })

  it('writes one titled block per group', () => {
    expect(orderText('List', groupOrder(rows, false), (s) => s, () => '5')).toBe('List\n\nout:\n- out: 5\n\norder_now:\n- now: 5')
  })
})

describe('expiry and first steps', () => {
  it('sorts expiring items by the nearest date', () => {
    const rows = [row({ name: 'b', expiringQuantity: 1, nearestExpiry: '2026-03-01' }), row({ name: 'none' }), row({ name: 'a', expiringQuantity: 2, nearestExpiry: '2026-02-01' })]
    expect(expiringItems(rows).map((r) => r.name)).toEqual(['a', 'b'])
  })

  it('counts calendar days across a year', () => {
    expect(daysUntil('2027-01-02', '2026-12-31')).toBe(2)
  })

  it('asks for a receipt only when nothing was ever received or used', () => {
    expect(awaitsFirstReceipt([row({ onHand: 0 })])).toBe(true)
    expect(awaitsFirstReceipt([row({ onHand: 0, usedLast90Days: 3 })])).toBe(false)
    expect(awaitsFirstReceipt([])).toBe(false)
  })
})
