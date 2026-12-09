import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { explorer, getNetwork, parseNetwork, setNetwork, NETWORK_KEY, isMainnetRoute } from './network'
import { NetworkSwitch } from './NetworkSwitch'
import { MainnetGate } from './MainnetGate'

beforeEach(() => { window.localStorage.clear(); window.history.replaceState(null, '', '/') })

describe('network mode', () => {
  it('defaults to testnet and only flips on an explicit mainnet', () => {
    expect(getNetwork()).toBe('testnet')
    expect(parseNetwork('junk')).toBeNull()
    window.history.replaceState(null, '', '/app?network=mainnet')
    expect(getNetwork()).toBe('mainnet')
    expect(window.localStorage.getItem(NETWORK_KEY)).toBe('mainnet')
    window.history.replaceState(null, '', '/app')
    expect(getNetwork()).toBe('mainnet')
    setNetwork('testnet')
    expect(getNetwork()).toBe('testnet')
    expect(window.location.search).toBe('')
  })
  it('builds explorer links for the selected network only', () => {
    const h = 'ab'.repeat(32)
    expect(explorer.tx('mainnet', h)).toContain('/mainnet/')
    expect(explorer.ccdscanTx('mainnet', h)).toMatch(/^https:\/\/ccdscan\.io\/.*dnetwork=mainnet/)
    expect(explorer.ccdscanTx('testnet', h)).toMatch(/^https:\/\/testnet\.ccdscan\.io\//)
    expect(explorer.tx('testnet', h)).toContain('/testnet/')
  })
  it('knows the mainnet routes', () => {
    expect(isMainnetRoute('/app/mainnet')).toBe(true)
    expect(isMainnetRoute('/app/pay')).toBe(false)
  })
  it('switch persists the choice', () => {
    render(<MemoryRouter initialEntries={['/app/mainnet']}><NetworkSwitch route="stay" /></MemoryRouter>)
    fireEvent.click(screen.getByTestId('network-mainnet'))
    expect(window.localStorage.getItem(NETWORK_KEY)).toBe('mainnet')
    expect(screen.getByTestId('network-switch').getAttribute('data-network')).toBe('mainnet')
    fireEvent.click(screen.getByTestId('network-testnet'))
    expect(window.localStorage.getItem(NETWORK_KEY)).toBe('testnet')
  })
  it('gate offers the mainnet view and a way back to testnet', () => {
    const spy = vi.fn()
    window.addEventListener('payonce:network', spy)
    render(<MemoryRouter><MainnetGate /></MemoryRouter>)
    expect(screen.getByTestId('gate-open-mainnet').getAttribute('href')).toContain('/app/mainnet')
    fireEvent.click(screen.getByTestId('gate-switch-testnet'))
    expect(spy).toHaveBeenCalled()
  })
})

describe('mainnet mode and receipts', () => {
  it('a specific receipt link is never redirected; only the generic page has a mainnet equivalent', async () => {
    const { isTestnetReceipt, mainnetEquivalent } = await import('./network')
    expect(isTestnetReceipt('/app/receipt/11')).toBe(true)
    expect(isTestnetReceipt('/app/receipt/3ARQvcV/187742641995')).toBe(true)
    expect(isTestnetReceipt('/app/receipt')).toBe(false)
    expect(mainnetEquivalent('/app/receipt/11')).toBeNull()
    expect(mainnetEquivalent('/app/receipt')?.id).toBe('receipt')
  })
})
