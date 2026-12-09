import { describe, expect, it } from 'vitest'
import fx from '../../../api/test/fixtures-chain-receipt.json'
import { decodePcr1, fromWalletProxy, receiptHash, type WalletProxyStatus } from './chainReceipt'

const W = (tx: string) => (fx as unknown as Record<string, { wallet_proxy: WalletProxyStatus }>)[tx].wallet_proxy

describe('PCR1 in the browser', () => {
  it('derives the same hash as the API and the CLI', async () => {
    const tx = '9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e'
    const r = fromWalletProxy(W(tx), tx)
    expect(r?.held_micro).toBe('0')
    expect(await receiptHash(r!)).toBe('4a8dd0023b1f3c944ff136c9665b99ecb575d59436d0f506e2c084821860ec05')
    const t2 = 'd7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61'
    expect(await receiptHash(fromWalletProxy(W(t2), t2)!)).toBe('eb72a7ccd00084126328fbcb2ca7cda408d68b9b153f49b3ed4fdc674d0b78cd')
  })
  it('decodes PCR1 anchor bytes', () => {
    const d = decodePcr1('50435231' + 'ab'.repeat(32) + 'cd'.repeat(32) + '0'.repeat(64))
    expect(d).toEqual({ receipt_hash: 'ab'.repeat(32), payment_tx: 'cd'.repeat(32), prev_anchor_tx: null })
    expect(decodePcr1('50564f5031')).toBeNull()
  })
})
