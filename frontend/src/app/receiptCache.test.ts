import { describe, expect, it, beforeEach } from 'vitest'
import { payableSchema, receiptSchema } from '../lib/api'
import bundled from './data/demoReceipts.json'
import { saveReceipt, savedReceipt } from './receiptCache'

const S1 = '3ARQvcVD68vDEkHLcNjfec3G7GVtAPMTqZ3uhcy33PLya2uExr'
const S2 = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB'

describe('receipt fallback', () => {
  beforeEach(() => localStorage.clear())
  it('bundles the two receipts the landing inbox links to, in the live API shape', () => {
    for (const [k, v] of Object.entries(bundled.items)) {
      expect(() => payableSchema.parse(v.payable), k).not.toThrow()
      expect(() => receiptSchema.parse(v.receipt), k).not.toThrow()
      expect((v.payable as { status: { kind: string } }).status.kind).toBe('paid')
    }
    expect(savedReceipt(S1, 5025)?.source).toBe('bundled')
    expect(savedReceipt(S2, 1493)?.source).toBe('bundled')
    expect(savedReceipt(S2, 99999)).toBeNull()
  })
  it('prefers the copy this browser saved last', () => {
    const b = savedReceipt(S2, 1493)!
    saveReceipt(S2, 1493, b.payable, b.receipt)
    expect(savedReceipt(S2, 1493)?.source).toBe('this browser')
  })
})
