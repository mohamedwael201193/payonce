import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { JudgePath, TryCheck, TRY_ACCOUNT, REAL_ACCOUNT, stampText, isRealBusiness } from './TryCheck'

const ok = (o: object) => new Response(JSON.stringify(o), { status: 200 })
const base = { payable: false, verified_name: 'PayOnce Labs', identity_kind: 'business', standin: true, reasons: [], checks: [], subject: {}, evidence_hash: 'e'.repeat(64), checked_at: '2026-11-28T12:00:00Z' }

beforeEach(() => vi.stubGlobal('fetch', vi.fn()))

describe('stampText', () => {
  it('Match only when payable', () => {
    expect(stampText({ verdict: 'MATCH', payable: true, verified_name: 'A' }).word).toBe('Match')
    expect(stampText({ verdict: 'MATCH', payable: false, verified_name: 'A' }).word).toBe('Not payable yet')
  })
  it('Close match uses the EU wording and the agent asks first', () => {
    const s = stampText({ verdict: 'CLOSE_MATCH', payable: false, verified_name: 'PayOnce Labs' })
    expect(s.word).toBe('Close match')
    expect(s.line).toBe('Did you mean “PayOnce Labs”? The agent asks you first.')
  })
  it('No match pays nothing', () => expect(stampText({ verdict: 'NO_MATCH', payable: false, verified_name: 'A' }).line).toBe('The agent pays nothing.'))
})

describe('TryCheck', () => {
  it('one click on an example runs a real check and shows the stamp', async () => {
    const f = vi.fn(async (_u: string) => ok({ ...base, verdict: 'NO_MATCH' }))
    vi.stubGlobal('fetch', f)
    render(<MemoryRouter><TryCheck /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: /A different company/ }))
    expect(await screen.findByRole('heading', { name: /^No match: / })).toBeInTheDocument()
    expect(screen.getByText('The agent pays nothing.')).toBeInTheDocument()
    expect(f.mock.calls.map((c) => String(c[0]))).toContainEqual(expect.stringContaining(`/api/p/${TRY_ACCOUNT}/check?name=Northwind%20Office%20Supplies`))
    expect(screen.getByRole('link', { name: /Open this payee/ })).toHaveAttribute('href', expect.stringContaining(`/p/${TRY_ACCOUNT}`))
    expect(screen.getByTestId('try-standin')).toHaveTextContent(/test name/i)
  })
  it('shows an honest error and no verdict when the API is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down') }))
    render(<MemoryRouter><TryCheck /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: /The registered name/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not reach/i)
    expect(screen.queryByRole('heading', { name: /match/i })).toBeNull()
  })
})

describe('TryCheck real business', () => {
  it('isRealBusiness needs a business MATCH that is not a stand-in', () => {
    expect(isRealBusiness({ verdict: 'MATCH', identity_kind: 'business', standin: false })).toBe(true)
    expect(isRealBusiness({ verdict: 'MATCH', identity_kind: 'business', standin: true })).toBe(false)
    expect(isRealBusiness({ verdict: 'UNVERIFIED', identity_kind: null, standin: false })).toBe(false)
  })
  it('hides the devmo payee until the chain shows a bound business proof', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok({ ...base, verdict: 'UNVERIFIED', identity_kind: null, standin: false, verified_name: null })))
    render(<MemoryRouter><TryCheck /></MemoryRouter>)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('button', { name: /A real business/ })).toBeNull()
  })
  it('offers devmo once bound, and checks against its account', async () => {
    const f = vi.fn(async (u: string) => ok(String(u).includes(REAL_ACCOUNT)
      ? { ...base, verdict: 'MATCH', payable: true, verified_name: 'devmo', standin: false }
      : { ...base, verdict: 'NO_MATCH' }))
    vi.stubGlobal('fetch', f)
    render(<MemoryRouter><TryCheck /></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: /A real business/ }))
    await userEvent.click(screen.getByRole('button', { name: /The proven company name/ }))
    expect(await screen.findByRole('heading', { name: /^Match: / })).toBeInTheDocument()
    expect(screen.getAllByText(/Test IDP \(Business\)/).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: /Open this payee/ })).toHaveAttribute('href', expect.stringContaining(`/p/${REAL_ACCOUNT}`))
  })
})

describe('JudgePath', () => {
  it('lists the steps with real links', () => {
    render(<MemoryRouter><JudgePath /></MemoryRouter>)
    expect(screen.getByRole('link', { name: /watch the live run/ })).toHaveAttribute('href', '/demo')
    expect(screen.getByRole('link', { name: /Run everything/ })).toHaveAttribute('href', '/app/proof/judges#break-it')
    expect(screen.getByRole('link', { name: /take the 60 s tour/ })).toHaveAttribute('href', '/try')
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })
})
