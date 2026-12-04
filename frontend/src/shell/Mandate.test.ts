import { describe, expect, it } from 'vitest'
import { mandateGovernsPayment, type MandateDoc } from './Mandate'

const mandate = (over: Partial<MandateDoc> = {}): MandateDoc => ({
  hash: 'abc123def456',
  account: 'buyer-agent',
  agent_token: 1,
  per_purchase_micro: '100000',
  total_micro: '1000000',
  expires_at: '2027-01-01T00:00:00Z',
  expired: false,
  current: true,
  spent_micro: '20000',
  remaining_micro: '980000',
  ...over,
})

describe('mandateGovernsPayment', () => {
  it('is true for an agent payment from the mandate account within the cap', () => {
    expect(mandateGovernsPayment(mandate(), { payer: 'buyer-agent', amount_display: '0.02 CCD' })).toBe(true)
  })
  it('is false for a 1 CCD wallet payment the mandate does not govern', () => {
    expect(mandateGovernsPayment(mandate(), { payer: 'someone-else', amount_display: '1 CCD' })).toBe(false)
    expect(mandateGovernsPayment(mandate(), { payer: 'buyer-agent', amount_display: '1 CCD' })).toBe(false)
  })
})
