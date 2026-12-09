import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MainnetPay } from './MainnetPay'

const PAYER = '2wkGgsDmdmXjfKEn1y35kAFAfNL84HD8kzhwSFqG1HvBAcdWn3'
const TX = 'd605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3'
const json = (b: unknown) => ({ ok: true, status: 200, json: async () => b }) as Response
const book = (tag: string) => ({ live: { payable_1: { ok: true, value: { payee: '3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo', amount: '10000', status: { tag, payer: tag === 'Paid' ? PAYER : null } } } }, book: { txs: [{ step: 'pay_ccd invoice #2', tx: TX }] } })

afterEach(() => vi.unstubAllGlobals())

describe('mainnet invoice card', () => {
  it('Paid: shows Paid, the tx, no connect button, and a try-again that only runs a dry run', async () => {
    const fetchMock = vi.fn(async (u: string) => {
      if (u.includes('/api/mainnet/book')) return json(book('Paid'))
      if (u.includes('/api/mainnet/tx/')) return json({ outcome: 'success', block_height: 55372632, block_time: '2026-12-09T20:39:08.373Z' })
      if (u.includes('/api/mainnet/pay/check')) return json({ decision: 'refuse', dry_run: { outcome: 'refused', reject_code: -5 } })
      throw new Error(u)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<MainnetPay payableId={2} invoiceUrl="/x" />)
    await waitFor(() => expect(screen.getByTestId('mainnet-pay-status').textContent).toBe('Paid'))
    expect(screen.queryByTestId('mainnet-pay-connect')).toBeNull()
    expect(screen.queryByText(/Connect Concordium Wallet/)).toBeNull()
    expect(screen.getByTestId('mainnet-pay-tx').getAttribute('href')).toContain(TX)
    fireEvent.click(screen.getByRole('button', { name: 'Try paying it again' }))
    await waitFor(() => expect(screen.getByTestId('mainnet-pay-again-result').textContent).toMatch(/Refused by the contract \(reject code -5/))
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('payer=' + PAYER))).toBe(true)
  })
  it('Unpaid: shows the wallet flow', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(book('Unpaid'))))
    render(<MainnetPay payableId={2} invoiceUrl="/x" />)
    await waitFor(() => expect(screen.getByTestId('mainnet-pay-connect')).toBeTruthy())
  })
})
