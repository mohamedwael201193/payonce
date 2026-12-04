import { describe, expect, it } from 'vitest'
import { hashesMatch, sha256HexOfBytes } from './invoiceHash'
import { checkWord } from './Checks'
import { receiptBookRef, verifierHeadline } from '../lib/copy'
import { receiptLookup } from './ReceiptView'
import type { CheckRow } from '../lib/types'

describe('invoice hash compare', () => {
  it('hashesMatch is case-insensitive and ignores a 0x prefix', () => {
    const h = '091bdffe04d4546b81feae8078c906c316c7c31d937d5b54835bde6a2c6ac9c7'
    expect(hashesMatch(h, h.toUpperCase())).toBe(true)
    expect(hashesMatch('0x' + h, h)).toBe(true)
    expect(hashesMatch(h, '00'.repeat(32))).toBe(false)
    expect(hashesMatch('abcd', h)).toBe(false)
  })
  it('sha256HexOfBytes matches the known pay-link invoice preimage', async () => {
    const text = 'payonce dashboard pay link 42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB 3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue 1000000 CCD 187742641995'
    const hex = await sha256HexOfBytes(new TextEncoder().encode(text))
    expect(hex).toBe('091bdffe04d4546b81feae8078c906c316c7c31d937d5b54835bde6a2c6ac9c7')
  })
})

describe('receipt helpers', () => {
  it('names the payment book and never falls back to the v2 registry', () => {
    expect(receiptBookRef({ book: '<13173,0>' }, { book: '<13150,0>' })).toBe('<13173,0>')
    expect(receiptBookRef(null, { book: '<13173,0>' })).toBe('<13173,0>')
    expect(receiptBookRef(null, null)).toBeNull()
  })
  it('treats a missing invoice file as an optional step, not a gap', () => {
    const checks = [
      { id: 'status', status: 'ok' },
      { id: 'doc', status: 'not_run' },
    ]
    const line = verifierHeadline({ passed: 9, total: 10, checks }, '05:02')
    expect(line).toContain('1 of 1 chain checks passed')
    expect(line).toContain('Drop the invoice file to check its hash against the chain')
    expect(checkWord({ id: 'doc', label: 'x', status: 'not_run', detail: '', layer: 'chain' } as CheckRow)).toBe('Optional')
    expect(checkWord({ id: 'status', label: 'x', status: 'not_run', detail: '', layer: 'chain' } as CheckRow)).toBe('Not run')
  })
  it('receiptLookup prefers the URL, then facts, then the receipt payment tx and book', () => {
    const facts = {
      status: { kind: 'paid' as const, payer: 'P', paid_at: 't', payment_tx: 'aa'.repeat(32), payment_tx_source: 'chain' as const },
      book: '<13173,0>',
    }
    const receipt = { txs: [{ label: 'Payment', tx_hash: 'bb'.repeat(32) }], book: '<13172,0>' } as never
    expect(receiptLookup({ facts: facts as never, receipt })).toEqual({ tx: 'aa'.repeat(32), book: '<13173,0>' })
    expect(receiptLookup({ lookup: { tx: 'cc'.repeat(32), book: 'demo' }, facts: facts as never, receipt })).toEqual({
      tx: 'cc'.repeat(32),
      book: 'demo',
    })
  })
})
