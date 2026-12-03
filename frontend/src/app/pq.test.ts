import { describe, expect, it } from 'vitest'
import fx from './pq.fixture.json'
import { canonicalJson, survives, verifyInBrowser, type PqKey, type PqReceipt } from './pq'

const rc = fx.receipt as unknown as PqReceipt
const key = fx.key as unknown as PqKey

describe('quantum-durable receipt, verified in the browser', () => {
  it('canonicalJson sorts keys like the API', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] })).toBe('{"a":[{"c":3,"d":2}],"b":1}')
  })
  it('a real-shape receipt passes: record hash, message, ML-DSA-65 and SLH-DSA', async () => {
    const rows = await verifyInBrowser(rc, key)
    for (const id of ['record', 'message', 'ml', 'slh']) expect(rows.find((r) => r.id === id)?.ok, id).toBe(true)
  })
  it('an edited payee fails; a wrong pinned block fails; Q-day keeps only SHA-256 + PQ rows', async () => {
    const bad = structuredClone(rc); bad.record.payment.payee = bad.record.payment.payer
    expect((await verifyInBrowser(bad, key)).find((r) => r.id === 'record')?.ok).toBe(false)
    const rows = await verifyInBrowser(rc, key, async () => ({ status: 'finalized', blockHashes: ['00'.repeat(32)] }))
    expect(rows.find((r) => r.id === 'pin-pay')?.ok).toBe(false)
    const kept = rows.filter(survives)
    expect(kept.map((r) => r.id)).toEqual(['record', 'message', 'ml', 'slh'])
  })
})
