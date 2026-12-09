// v9 routing, shell and seller-key tests. Renders the real <AppRoutes/> in a
// MemoryRouter against a mocked API that records every call.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes, legacyPayTarget, routeFamily } from './App'
import { BANNED_WORDS } from './lib/copy'

vi.mock('./landing/LandingPage', () => ({ LandingPage: () => <h1>Landing stub</h1> }))

configure({ asyncUtilTimeout: 10_000 })

const S1 = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB'
const S2 = '3ARQvcVD68vDEkHLcNjfec3G7GVtAPMTqZ3uhcy33PLya2uExr'
const DAY = 86_400_000
const due = (d: number) => new Date(Date.now() + d * DAY).toISOString()

const CONFIG = {
  network: 'testnet',
  registry: { index: 13150, subindex: 0, module_ref: 'MODREF' },
  cis8004_test_instance: { index: 12802, subindex: 0, official_module_ref: 'OFF', is_official_registry: true },
  reservation_secs: 3600,
  co_signer_margin_secs: 60,
  assets: { ccd: { decimals: 6, label: 'CCD (testnet)' }, eudemo: { decimals: 6, label: 'EUDemo (testnet demo token)' } },
  payer_label: 'PayOnce test payer',
  sponsor_label: 'Lab seller account',
  explorer: { tx: 'https://ccdexplorer.io/testnet/transaction/', instance: 'https://ccdexplorer.io/testnet/instance/' },
  vendor_list: [
    { seller: S1, label: 'Lab seller' },
    { seller: S2, label: 'Second seller' },
  ],
  sellers: [
    { seller: S1, label: 'PayOnce Seller', agent_token: 1476, badge: 'b1', badge_url: 'https://example.test/b1', agent_card_url: 'https://example.test/c1' },
    { seller: S2, label: 'PayOnce Seller 2', agent_token: 1506, badge: 'b2', badge_url: 'https://example.test/b2', agent_card_url: 'https://example.test/c2' },
  ],
  build: { vendor_list_enforced_by_co_signer: true, named_payer_on_invoice: true, confirm_by: 'payer', header_expiry_bound: true, co_signer_runs_as: 'x' },
  limits: { new_invoices_per_hour: 3, attempts_per_minute_per_ip: 10 },
  verifier: { file: 'verify-payable-v2.mjs', version_date: '2026-11-24' },
  as_of: '2026-11-24T10:42:07Z',
}
const HEALTH = {
  chain: { reachable: true, checked_at: '2026-11-24T10:42:07Z' },
  node_busy: false,
  payer: { status: 'ok' },
  sponsor: { status: 'ok' },
  wallet_eudemo: { status: 'ok' },
  co_signer: { status: 'ok' },
  budget: { new_invoices_left_this_hour: 3, attack_sends_left_this_hour: 5 },
}
const ITEMS = [
  { seller: S1, payable_id: 1, asset: 'ccd', amount_display: '0.500000 CCD', due: due(-2), status: 'paid', label: 'Lab invoice 1' },
  { seller: S1, payable_id: 2, asset: 'ccd', amount_display: '0.500000 CCD', due: due(2), status: 'Unpaid', label: 'Lab invoice 2', kind: 'demo' },
  { seller: S2, payable_id: 1, asset: 'ccd', amount_display: '0.500000 CCD', due: due(-1), status: 'paid', label: 'Second seller invoice 1' },
]
const STATS = { payables_total: 3, paid_total: 2, refused_on_chain_since_deploy: 7, last_verifier_run_at: '2026-11-26T03:41:30.615Z' }

function facts(seller: string, id: number) {
  const paid = id === 1
  return {
    payable_id: id,
    asset: { kind: 'ccd', token: 'CCD' },
    amount: '500000',
    amount_display: '0.500000 CCD',
    payee: `PAYEE-${seller.slice(0, 4)}-${id}`,
    seller,
    due: due(2),
    is_past_due: false,
    status: paid
      ? { kind: 'paid', payer: 'PAYER', paid_at: '2026-11-24T10:00:00Z', payment_tx: 'ab'.repeat(32), payment_tx_source: 'chain' }
      : { kind: 'unpaid' },
    agent: { registry: { index: 12802, subindex: 0 }, token: '1' },
    doc_sha256: 'cd'.repeat(32),
    label: 'x',
  }
}
const CHECKS = (mode: string) => ({
  payable_id: 2,
  mode,
  verdict: mode === 'after_pay' ? 'paid' : 'ready',
  passed: 2,
  total: 2,
  blocked_reason: null,
  checks: [
    { id: 'a', label: 'Payable is registered', status: 'ok', detail: 'found', layer: 'chain' },
    { id: 'b', label: 'Document hash matches', status: 'ok', detail: 'same', layer: 'app' },
  ],
  checked_at: '2026-11-26T04:00:00Z',
  read_ms: 10,
})

let calls: Array<{ url: string; method: string; body?: string }>
const JOB = 'a'.repeat(24)

function mockApi() {
  calls = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ url, method, body: init?.body as string | undefined })
      const u = new URL(url, 'http://x')
      const seller = u.searchParams.get('seller') ?? S1
      const m = /\/api\/payables\/(\d+)(\/\w+)?$/.exec(u.pathname)
      let body: unknown = null
      if (u.pathname === '/api/invoices') body = { items: ITEMS }
      else if (u.pathname === '/api/stats') body = STATS
      else if (u.pathname === '/api/config') body = CONFIG
      else if (u.pathname === '/api/health') body = HEALTH
      else if (u.pathname === '/api/judges/files') body = { files: [] }
      else if (u.pathname === '/api/age-proof/health') return { ok: false, status: 503, json: async () => ({ error: { code: 'prover_unavailable', layer: 'server', message: 'not provisioned', retryable: false } }) }
      else if (u.pathname === '/api/check-payee') {
        const payee = u.searchParams.get('payee')
        const good = payee === S1
        body = { verdict: good ? 'MATCH' : 'UNVERIFIED', payable: good, verified_name: good ? 'PayOnce Labs' : null, identity_kind: good ? 'business' : null, standin: true, reasons: [good ? 'The account belongs to PayOnce Labs.' : 'Verification not possible.'], checks: [], subject: { contract: '<13173,0>', seller, payee, invoice_name: 'PayOnce Labs', book: { status: good ? 'Bound' : 'NotBound' }, proof_anchor: null }, evidence_hash: 'e'.repeat(64), checked_at: '2026-11-30T00:00:00Z' }
      } else if (u.pathname === '/api/getpaid' && method === 'POST') body = { job_id: JOB }
      else if (u.pathname === `/api/getpaid/${JOB}`) body = { job_id: JOB, stage: 'paid', check: null, hold_ends_at: null, pay_tx: 'p'.repeat(64).replace(/p/g, 'a'), amount_display: '1 CCD', payer_label: 'reference payer run by PayOnce', error: null, payable_id: 150, txs: { ack: null, register: 'b'.repeat(64), pay: 'a'.repeat(64) } }
      else if (u.pathname === `/api/getpaid/${JOB}/again` && method === 'POST') body = { refused: true, tx_hash: 'c'.repeat(64), code: -5, name: 'WrongStatus', note: 'refused' }
      else if (u.pathname === '/api/cosigner/dry-run') body = { decision: 'REFUSE', reason: 'wrong-recipient', plain: 'The policy gate would refuse this transfer. Nothing was sent.', tx_sent: false }
      else if (m && m[2] === '/verify') body = CHECKS(JSON.parse(init!.body as string).mode)
      else if (m && m[2] === '/pay') body = { job_id: 'job1', payable_id: Number(m[1]), rail: 'ccd', steps: ['check_status', 'submit'] }
      else if (m && !m[2]) body = facts(seller, Number(m[1]))
      else if (m && m[2] === '/document') return { ok: true, status: 200, text: async () => `Payee: PAYEE-${seller.slice(0, 4)}-${m[1]}\n`, json: async () => ({}) }
      else if (u.pathname === '/api/jobs/job1') body = { job_id: 'job1', payable_id: 2, rail: 'ccd', state: 'running', steps: [], outcome: null, started_at: '2026-11-28T06:00:00Z', finished_at: null }
      else if (/\/api\/receipts\/(\d+)/.test(u.pathname))
        body = {
          payable_id: Number(/receipts\/(\d+)/.exec(u.pathname)![1]),
          seller,
          amount_display: '0.500000 CCD',
          payee: 'PAYEE',
          payer_label: 'PayOnce test payer',
          txs: [{ label: 'Payment', tx_hash: 'ef'.repeat(32), explorer_url: 'x' }],
          verifier: null,
          payment_tx_source: 'chain',
        }
      if (!body) return { ok: false, status: 404, json: async () => ({}) }
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }
    }),
  )
}

function stubMedia(desktop: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: desktop,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }))
}

function Where() {
  const l = useLocation()
  return <p data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</p>
}

function renderAt(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AppRoutes />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
const where = () => screen.getByTestId('where').textContent

beforeEach(() => {
  mockApi()
  stubMedia(true)
  vi.stubGlobal('EventSource', class { onmessage = null; onerror = null; close() {} })
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  try {
    window.localStorage.clear()
  } catch {
    /* ignore */
  }
})
afterEach(() => vi.unstubAllGlobals())

describe('legacy redirects', () => {
  const cases: Array<[string, string]> = [
    ['/dashboard', '/app'],
    ['/dashboard?tab=pick#pay', '/app'],
    ['/dashboard/pay?tab=pick', '/app'],
    ['/dashboard/pay?tab=try', '/app/proof/break'],
    [`/dashboard/pay?tab=receipt&payable=1&seller=${S2}`, `/app/receipt/${S2}/1`],
    ['/judges', '/app/proof/judges'],
    [`/receipt/1?seller=${S2}`, `/app/receipt/${S2}/1`],
    ['/verify-age', '/app/proof/age'],
    [`/?payable=2&seller=${S1}`, `/app/receipt/${S1}/2`],
    ['/app/agent', '/app/proof/agent'],
    ['/app/break', '/app/proof/break'],
    ['/app/judges', '/app/proof/judges'],
    ['/app/age?x=1', '/app/proof/age?x=1'],
    [`/app/pay/${S1}/2`, '/app'],
    ['/app/invoices', '/app'],
    ['/app/home', '/app'],
    ['/app/x402', '/app/agents/x402'],
    ['/app/check', '/app/pay/check'],
    ['/app/payments', '/app/pay/agents'],
    ['/app/get-verified', '/app/get-paid'],
    ['/app/sell', '/app/get-paid/sell'],
    ['/app/books', '/app/get-paid/books'],
    ['/app/run', '/app/agents'],
    ['/app/receipts', '/app/proof'],
    ['/app/vault', '/app/proof/vault'],
    ['/app/wallet', '/app/pay'],
  ]
  for (const [from, to] of cases) {
    it(`${from} -> ${to}`, async () => {
      renderAt(from)
      await waitFor(() => expect(where()).toBe(to))
    })
  }

  it('an unknown /app address shows a real not-found view, not the flow', async () => {
    renderAt('/app/nope')
    expect(await screen.findByTestId('not-found')).toBeInTheDocument()
    expect(where()).toBe('/app/nope')
  })

  it('an unknown top-level address shows not-found at the same URL', async () => {
    renderAt('/nope')
    expect(await screen.findByTestId('not-found')).toBeInTheDocument()
    expect(where()).toBe('/nope')
  })

  it('/faq opens the FAQ on /how', async () => {
    renderAt('/faq')
    await waitFor(() => expect(where()).toBe('/how#faq'))
  })

  it('legacyPayTarget maps every tab once', () => {
    expect(legacyPayTarget(new URLSearchParams('tab=check&payable=3&seller=X'))).toBe('/app')
    expect(legacyPayTarget(new URLSearchParams('tab=receipt&payable=3'))).toBe('/app/receipt/any/3')
  })
  it('the route family ignores the invoice', () => {
    expect(routeFamily('/app/receipt/S/1')).toBe(routeFamily('/app/receipt/S/2'))
  })
})

describe('shell', () => {
  it('S1 shell: a left sidebar with exactly 5 sections: Home, Pay, Get paid, Agents, Proof', async () => {
    renderAt('/app')
    await screen.findByRole('heading', { level: 1, name: /Overview|Home/ })
    expect(screen.getByTestId('overview-s1')).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'App' })
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Home', 'Pay', 'Get paid', 'Agents', 'Proof'])
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('back-to-site')).toHaveAttribute('href', '/')
  })

  it('switching tabs swaps only the outlet: the shell node is the same element', async () => {
    const user = userEvent.setup()
    renderAt('/app')
    await screen.findByRole('heading', { level: 1, name: 'Home' })
    const shell = screen.getByTestId('app-shell')
    await user.click(within(screen.getByRole('navigation', { name: 'App' })).getByRole('link', { name: 'Agents' }))
    await screen.findByRole('heading', { level: 1, name: /agent checks who/ })
    expect(screen.getByTestId('app-shell')).toBe(shell)
    expect(within(screen.getByRole('navigation', { name: 'App' })).getByRole('link', { name: 'Agents' })).toHaveAttribute('aria-current', 'page')
  })

  it('judges stays inside the shell, the sidebar marks Proof as current and the one-row proof tabs mark Judges', async () => {
    renderAt('/app/proof/judges')
    await screen.findByRole('heading', { level: 1, name: 'For judges' })
    expect(screen.getByTestId('app-shell')).toBeInTheDocument()
    const nav = within(screen.getByRole('navigation', { name: 'App' }))
    expect(nav.getByRole('link', { name: 'Proof' })).toHaveAttribute('aria-current', 'page')
    expect(nav.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current')
    const tabs = within(screen.getByTestId('subtabs'))
    expect(tabs.getByRole('link', { name: 'Judges' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByTestId('ledger-nav')).toBeNull()
  })
})

describe('run it: the one guided flow', () => {
  it('payer -> invoice -> v3 check (Match) -> review sheet (modal, Escape closes) -> the buyer agent pays on v3 -> paid once -> second payment refused -5', async () => {
    const user = userEvent.setup()
    renderAt('/app/run')
    await user.click(await screen.findByRole('button', { name: 'Use the testnet buyer agent' }))
    await user.click(await screen.findByRole('button', { name: 'Get an invoice' }))
    await user.click(await screen.findByRole('button', { name: 'Let the agent check it' }))
    const verdict = await screen.findByTestId('run-verdict')
    expect(verdict).toHaveTextContent('Match')
    const v = calls.find((c) => c.url.includes('/api/check-payee'))!
    expect(v.url).toContain('book=demo')
    expect(v.url).toContain(`payee=${S1}`)
    await user.click(screen.getByRole('button', { name: 'Approve and pay' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Approve and pay' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Approve and pay' }))
    await screen.findByText('Paid once', { selector: '.rn-verdict__word' })
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/api/getpaid'))).toBe(true)
    expect(calls.some((c) => /\/api\/payables\/\d+\/pay/.test(c.url)), 'no v2 pay call').toBe(false)
    expect(screen.getByRole('link', { name: /register_payable/ })).toHaveAttribute('href', expect.stringContaining('b'.repeat(64)))
    await user.click(screen.getByRole('button', { name: 'Send a second payment' }))
    expect(await screen.findByText(/WrongStatus, code -5/)).toBeInTheDocument()
  })

  it('the fake (a lookalike account with the same name) is not payable: nothing to approve', async () => {
    const user = userEvent.setup()
    renderAt('/app/run')
    await user.click(await screen.findByRole('button', { name: 'Use the testnet buyer agent' }))
    await user.click(await screen.findByRole('button', { name: 'Get an invoice' }))
    await user.click(await screen.findByLabelText(/A fake/))
    await user.click(screen.getByRole('button', { name: 'Let the agent check it' }))
    expect(await screen.findByTestId('run-verdict')).toHaveTextContent('Not possible')
    expect(screen.queryByRole('button', { name: 'Approve and pay' })).toBeNull()
  })
})

describe('receipt deep links', () => {
  it('the receipt is a deep link: it works for a payable not paid in this session', async () => {
    renderAt(`/app/receipt/${S2}/1`)
    await screen.findByRole('heading', { name: 'Paid once' })
    expect(await screen.findByTestId('verifier-line')).toBeInTheDocument()
    expect(screen.getByTestId('verifier-command').textContent).toBe(
      `curl -s "https://payonce-api-n98a.onrender.com/api/payables/1/document?seller=${S2}" -o invoice-s2-1.txt
node src/verify-payable-v2.mjs 1 ${'ef'.repeat(32)} --seller ${S2} --doc invoice-s2-1.txt`,
    )
    for (const c of calls.filter((c) => /\/api\/receipts\//.test(c.url))) expect(c.url).toContain(`seller=${S2}`)
  })

  it('an unpaid receipt link says so and sends you to the flow', async () => {
    renderAt(`/app/receipt/${S1}/2`)
    const link = await screen.findByRole('link', { name: 'Pay this invoice' })
    expect(link.getAttribute('href')).toMatch(/^\/app\?invoice=2&seller=/)
  })
})

describe('try to fool it', () => {
  it('the injection attack is a real policy gate dry-run call, labelled as such', async () => {
    const user = userEvent.setup()
    renderAt('/app/proof/break')
    const btn = await screen.findByRole('button', { name: 'Try the injected instruction' })
    await waitFor(() => expect(btn).not.toHaveAttribute('aria-disabled'))
    await user.click(btn)
    const out = await screen.findByTestId('attack-outcome')
    expect(calls.some((c) => c.url.includes('/api/cosigner/dry-run'))).toBe(true)
    expect(out).toHaveTextContent('REAL CALL')
    expect(out).toHaveTextContent('Policy gate')
  })

  it('the fraudster button is disabled when no fraud payable exists', async () => {
    renderAt('/app/proof/break')
    const btn = await screen.findByRole('button', { name: /Pay a fraudster/ })
    expect(btn).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText(/Every open invoice on this registry is from a listed vendor/)).toBeInTheDocument()
  })
})

describe('copy bans on every app route', () => {
  const routes = ['/app', '/app/proof', `/app/receipt/${S2}/1`, '/app/proof/break', '/app/proof/age', '/app/proof/agent']
  for (const r of routes) {
    it(`no banned word, hype word or emoji on ${r.slice(0, 20)}`, async () => {
      renderAt(r)
      await screen.findAllByRole('heading')
      await new Promise((res) => setTimeout(res, 300))
      // The Testnet | Mainnet switch names both networks by design; the page copy itself must not.
      const body = document.body.cloneNode(true) as HTMLElement
      body.querySelectorAll('[data-testid="network-switch"]').forEach((el) => el.remove())
      const text = body.textContent ?? ''
      for (const b of BANNED_WORDS) {
        expect(text.toLowerCase(), `banned: ${b.word}`).not.toContain(b.word.toLowerCase())
      }
      for (const w of ['unleash', 'elevate', 'revolutionize', 'seamless', 'effortless', 'supercharge', 'game-changing', 'cutting-edge']) {
        expect(text.toLowerCase()).not.toContain(w)
      }
      expect(/\p{Extended_Pictographic}/u.test(text)).toBe(false)
    })
  }

  it('the judges page prints no typed test count and one fee figure', async () => {
    renderAt('/app/proof/judges')
    await screen.findByRole('heading', { level: 1, name: 'For judges' })
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/\b\d+ (Rust )?tests\b/)
    expect(text).not.toContain('19.6')
    expect(text).toContain('16.2 testnet CCD')
  })
})

describe('source rules for the app', () => {
  const files = import.meta.glob('./app/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
  it('no window.location.reload and no plain <a href="/..."> for internal routes', () => {
    for (const [path, src] of Object.entries(files)) {
      expect(src, path).not.toContain('location.reload')
      expect(src, path).not.toMatch(/<a\s+href="\/(?!\/)/)
    }
  })
  it('nothing in the app starts at opacity 0 except overlay motion in the sheet', () => {
    for (const [path, src] of Object.entries(files)) {
      if (path.endsWith('ui.tsx')) continue
      expect(src, path).not.toMatch(/initial=\{\{[^}]*opacity:\s*0/)
    }
  })
})
