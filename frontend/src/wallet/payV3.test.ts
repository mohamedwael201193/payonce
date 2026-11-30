// The Run-it flow and the dashboard pay through payV3 only: contract v3, sponsored (relay prepare + sendSponsoredTransaction).
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { payAgainV3, payCcdV3, rejectCodeOf } from './payV3'
import type { WalletSession } from './types'

const PAYER = '4MDjZpfasyxR8sJDnyXewHU13QzxpNmhn3xUmeBxcui8mUS7Ns'
const H = (c: string) => c.repeat(64)
const LINK = {
  acknowledge: { entrypoint: 'acknowledge_payee' as const, parameter: 'ab'.repeat(8), book: 'demo' as const },
  sponsored: { entrypoint: 'pay_ccd' as const, parameter: 'cd'.repeat(40), amount_micro_ccd: '1000000', book: 'demo' as const },
  invoice: { seller: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB', payable_id: 1_000_000_123, amount_micro: '1000000', register_tx: H('b'), book: '<13173,0>' },
}

type Call = { url: string; body: Record<string, unknown> | null }
function mockApi(opts: { wouldReject?: number; reject?: Record<string, { code: number; name: string }> } = {}) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(init.body as string) : null
    calls.push({ url, body })
    const reply = (status: number, b: unknown) => ({ ok: status < 400, status, text: async () => JSON.stringify(b) })
    if (url.endsWith('/api/relay/prepare')) {
      if (opts.wouldReject != null && body.entrypoint === 'pay_ccd') return reply(409, { error: { code: 'would_reject', message: `The contract would reject this call (reject code ${opts.wouldReject}); nothing was sponsored.` } })
      return reply(200, { mode: 'sponsor-first', transaction: { entrypoint: body.entrypoint, contract: { index: 13173, subindex: 0 }, amount: body.amount_micro_ccd ?? '0' }, sender: body.sender, sponsor: 'S', fee_paid_by: 'S', expires_at: '', schema: 'c2NoZW1h' })
    }
    const m = /\/api\/tx\/([0-9a-f]{64})\/status$/.exec(url)
    if (m) return reply(200, { status: 'finalized', reject: opts.reject?.[m[1]] ?? null })
    return reply(404, {})
  }))
  return calls
}
function session() {
  const sent: unknown[] = []
  const s: WalletSession = {
    kind: 'browser', account: PAYER, chainOk: true,
    sendUpdate: vi.fn(async () => { throw new Error('sendUpdate must not be used: the app pays sponsored on v3 only') }),
    signMessage: vi.fn(), requestProof: vi.fn(), disconnect: vi.fn(),
    sendSponsored: vi.fn(async (tx: unknown) => { sent.push(tx); return (tx as { entrypoint: string }).entrypoint === 'acknowledge_payee' ? H('1') : H('2') }),
  }
  return { s, sent }
}
afterEach(() => vi.unstubAllGlobals())

describe('payCcdV3: the one CCD pay path', () => {
  it('acknowledges first (sponsored, waits for finality), then pays pay_ccd sponsored on the v3 demo book with the amount attached', async () => {
    const calls = mockApi()
    const { s, sent } = session()
    const stages: string[] = []
    const legs = await payCcdV3(s, PAYER, LINK, (st) => stages.push(st))
    expect(legs).toEqual({ ack: H('1'), pay: H('2') })
    expect(stages).toEqual(['ack', 'ack-wait', 'pay', 'pay-wait'])
    const preps = calls.filter((c) => c.url.endsWith('/api/relay/prepare')).map((c) => c.body)
    expect(preps).toEqual([
      { sender: PAYER, entrypoint: 'acknowledge_payee', parameter: LINK.acknowledge.parameter, book: 'demo' },
      { sender: PAYER, entrypoint: 'pay_ccd', parameter: LINK.sponsored.parameter, book: 'demo', amount_micro_ccd: '1000000' },
    ])
    // the ack is finalized before pay_ccd is prepared (the relay dry-runs pay_ccd; without the ack the contract says -30)
    const order = calls.map((c) => (c.url.includes('/status') ? 'status' : c.body?.entrypoint))
    expect(order.indexOf('status')).toBeLessThan(order.indexOf('pay_ccd'))
    expect(sent).toHaveLength(2)
    expect((sent[1] as { contract: { index: number } }).contract.index).toBe(13173)
    expect(s.sendUpdate).not.toHaveBeenCalled()
  })

  it('skips the acknowledgment when the payer already acknowledged this payee version', async () => {
    mockApi()
    const { s } = session()
    expect(await payCcdV3(s, PAYER, { ...LINK, acknowledge: null })).toEqual({ pay: H('2') })
  })

  it('a chain refusal of the payment surfaces its v3 code and name', async () => {
    mockApi({ reject: { [H('2')]: { code: -29, name: 'PayeeNotMature' } } })
    const { s } = session()
    await expect(payCcdV3(s, PAYER, LINK)).rejects.toThrow(/PayeeNotMature, code -29/)
  })

  it('refuses to run without sponsored transactions (no fallback to an unsponsored or v2 update)', async () => {
    mockApi()
    const { s } = session()
    delete s.sendSponsored
    await expect(payCcdV3(s, PAYER, LINK)).rejects.toThrow(/sponsored/)
    expect(s.sendUpdate).not.toHaveBeenCalled()
  })
})

describe('payAgainV3', () => {
  it('the second payment is refused in the relay dry run (-5 WrongStatus): nothing is sent or charged', async () => {
    mockApi({ wouldReject: -5 })
    const { s } = session()
    const r = await payAgainV3(s, PAYER, LINK)
    expect(r).toMatchObject({ code: -5, name: 'WrongStatus', hash: null })
    expect(r.plain).toMatch(/already paid/)
    expect(s.sendSponsored).not.toHaveBeenCalled()
  })
  it('reads reject codes from messages', () => {
    expect(rejectCodeOf(new Error('The contract would reject this call (reject code -16); nothing was sponsored.'))).toBe(-16)
  })
})

describe('no v2 pay path left in the app source', () => {
  const files: string[] = []
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f) && !/\.test\./.test(f)) files.push(p) } }
  walk(join(__dirname, '..'))
  it('no source file names payable_registry_v2 or the v2 index 13150 in code, and no v2 pay route is called', () => {
    for (const f of files) {
      const code = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
      expect(code, f).not.toMatch(/payable_registry_v2\b|\b13150\b|\/api\/wallet\/pay-tx|\/api\/wallet\/invoice|\/api\/payables['`]|\/pay\$\{sellerQuery/)
    }
  })
})
