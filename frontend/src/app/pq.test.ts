import { describe, expect, it } from 'vitest'
import fx from './pq.fixture.json'
import {
  canonicalJson, survives, verifyInBrowser, parsePayment, recordedVerdictHolds,
  verdictRowLabel, paymentAmountLabel, payeeHeading, isUnnamedPayee,
  type PqKey, type PqReceipt, type WalletStatus,
} from './pq'

const rc = fx.receipt as unknown as PqReceipt
const key = fx.key as unknown as PqKey

const EUDEMO: WalletStatus = {
  status: 'finalized', outcome: 'success',
  sender: '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs',
  to: '4Vtd6WnC487iKJBh1wL6GkCicrgyhKWcbZMjaX33eJSzTqj1Tg',
  tokenId: 'EUDemo', tokenAmount: { decimals: 6, value: '10000' },
  memo: '783d70617961626c653a34326a615a5a676436396f58634757504e6a436a5966636265345a326679657759417779664642485a4c71567a6d526a4e423a3131',
  transactionHash: '690c5e2beebd25554b81e18d014aa81c7adde3f35bff505fe0615efe536d2214',
  blockHashes: ['875d18717c9d14901a428420886abd9580e7eade5f0ed848405efdad8b78e624'],
}

describe('post-quantum signed receipt, verified in the browser', () => {
  it('canonicalJson sorts keys like the API', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] })).toBe('{"a":[{"c":3,"d":2}],"b":1}')
  })
  it('a real-shape receipt passes: record hash, message, ML-DSA-65 and SLH-DSA', async () => {
    const rows = await verifyInBrowser(rc, key)
    for (const id of ['record', 'message', 'ml', 'slh', 'zk']) expect(rows.find((r) => r.id === id)?.ok, id).toBe(true)
    expect(rows.find((r) => r.id === 'zk')?.label).toContain('devmo')
  })
  it('an edited payee fails; a wrong pinned block fails; Q-day keeps only SHA-256 + PQ rows', async () => {
    const bad = structuredClone(rc); bad.record.payment.payee = bad.record.payment.payer
    expect((await verifyInBrowser(bad, key)).find((r) => r.id === 'record')?.ok).toBe(false)
    const rows = await verifyInBrowser(rc, key, async () => ({ status: 'finalized', blockHashes: ['00'.repeat(32)] }))
    expect(rows.find((r) => r.id === 'pin-pay')?.ok).toBe(false)
    expect(rows.find((r) => r.id === 'pay')?.ok).toBe(false)
    const kept = rows.filter(survives)
    expect(kept.map((r) => r.id)).toEqual(['record', 'message', 'ml', 'slh'])
  })
  it('parsePayment reads a finalized EUDemo (CIS-2) transfer whose memo names a PayOnce payable', () => {
    const pay = parsePayment(EUDEMO)
    expect(pay?.token_id).toBe('EUDemo')
    expect(pay?.payee).toBe(EUDEMO.to)
    expect(pay?.amount_micro).toBe('10000')
    expect(pay?.payable_id).toBe('11')
    expect(pay?.book).toBeNull()
    expect(parsePayment({ ...EUDEMO, outcome: 'reject' })).toBeNull()
    expect(parsePayment({ ...EUDEMO, memo: '00' })).toBeNull()
  })
  it('recordedVerdictHolds accepts an honest UNVERIFIED record and requires a name on MATCH', () => {
    expect(recordedVerdictHolds({ source: 'at_attestation', invoice_name: null, verdict: 'UNVERIFIED', verified_name: null, verified_country: null, identity_kind: null, proof_anchor: null, evidence_hash: null })).toBe(true)
    expect(recordedVerdictHolds({ ...rc.record.verdict, verdict: 'MATCH', verified_name: 'PayOnce Labs' })).toBe(true)
    expect(recordedVerdictHolds({ ...rc.record.verdict, verdict: 'MATCH', verified_name: null })).toBe(false)
  })
  it('an unnamed payee reads neutrally, not as an error', () => {
    const unnamed = { source: 'at_attestation', invoice_name: null, name_source: 'invoice_has_no_legal_name', verdict: 'UNVERIFIED', verified_name: null, verified_country: null, identity_kind: null, proof_anchor: null, evidence_hash: null }
    expect(isUnnamedPayee(unnamed)).toBe(true)
    expect(recordedVerdictHolds(unnamed)).toBe(true)
    expect(verdictRowLabel(unnamed)).toBe('payee name: not on invoice')
    expect(payeeHeading(unnamed)).toBe('payee name: not on invoice')
    expect(isUnnamedPayee({ invoice_name: 'invoice payee', name_source: 'invoice_fallback', verified_name: null })).toBe(true)
    expect(paymentAmountLabel({ tx: '', block_hash: '', book: null, payer: '', payee: '', amount_micro: '10000', token_id: 'EUDemo', registry_call: null })).toBe('0.01 EUDemo')
  })
  it('a matching pay_ccd chain row passes for the same payment, payee and amount', async () => {
    const pay = rc.record.payment
    const rows = await verifyInBrowser(rc, key, async () => ({
      status: 'finalized', outcome: 'success',
      sender: pay.payer, transactionHash: pay.tx, blockHashes: [pay.block_hash],
      trace: [
        { type: 'updated', receiveName: 'payable_registry_v3.pay_ccd', address: { index: 13173, subindex: 0 } },
        { type: 'transferred', from: { index: 13173, subindex: 0 }, to: pay.payee, amount: pay.amount_micro },
      ],
    }))
    expect(rows.find((r) => r.id === 'pin-pay')?.ok).toBe(true)
    expect(rows.find((r) => r.id === 'pay')?.ok).toBe(true)
    expect(rows.find((r) => r.id === 'zk')?.ok).toBe(true)
  })
})
