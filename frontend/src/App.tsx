import { HowPage, JudgesLandingPage, ProofLandingPage } from './landing/DeepPages'
import { Suspense, lazy, useEffect, useRef } from 'react'
import { retryImport } from './lib/chunkRecovery'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { AppShell } from './app/AppShell'
import { RunPage } from './app/run/RunPage'
import { dashEnabled } from './dash/flag'
const TryTour = page(() => import('./try/TryTour'), 'TryTour')
import { OverviewPage } from './shell/OverviewPage'
import { CheckPage } from './shell/CheckPage'
import { PaymentsPage, ReceiptsPage, BooksPage } from './shell/MorePages'

// Code splitting: the shell and the Run-it flow (the /app screen) ship in the
// main chunk; every other page is its own chunk, fetched on first visit. The
// agent page carries the bundled run record (~50 kB of JSON), so /app no longer
// downloads it up front.
function page<K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) {
  return lazy(() => retryImport(load).then((m) => ({ default: m[name] })))
}
const ReceiptPage = page(() => import('./app/pages/ReceiptPage'), 'ReceiptPage')
const BreakPage = page(() => import('./app/pages/BreakPage'), 'BreakPage')
const AgentPage = page(() => import('./app/pages/AgentPage'), 'AgentPage')
const JudgesPage = page(() => import('./app/pages/JudgesPage'), 'JudgesPage')
const QuantumPage = page(() => import('./app/pages/QuantumPage'), 'QuantumPage')
const HistoryPage = page(() => import('./app/pages/HistoryPage'), 'HistoryPage')
const X402Page = page(() => import('./app/pages/X402Page'), 'X402Page')

const NotFoundPage = page(() => import('./app/pages/ProofPage'), 'NotFoundPage')
const AgeProofPage = page(() => import('./pages/AgeProofPage'), 'AgeProofPage')
const DemoPage = page(() => import('./demo/DemoPage'), 'DemoPage')
const DashPage = page(() => import('./dash/DashPage'), 'DashPage')
const PayeePage = page(() => import('./dash/PayeePage'), 'PayeePage')
const CensusPage = page(() => import('./dash/CensusPage'), 'CensusPage')
const MainnetPage = page(() => import('./dash/MainnetPage'), 'MainnetPage')
const AuditPage = page(() => import('./integrations/AuditPage'), 'AuditPage')
const ControlsPage = page(() => import('./integrations/ControlsPage'), 'ControlsPage')
const ClaimPage = page(() => import('./integrations/ClaimPage'), 'ClaimPage')
const AccountabilityPage = page(() => import('./integrations/AccountabilityPage'), 'AccountabilityPage')
const SellPage = page(() => import('./app/pages/SellPage'), 'SellPage')
const VaultPage = page(() => import('./vault/VaultPage'), 'VaultPage')
const AgentsToolsPage = page(() => import('./nav/AgentsToolsPage'), 'AgentsToolsPage')
const LedgerPage = page(() => import('./nav/LedgerPage'), 'LedgerPage')
// Standalone docs and the CPQR-1 protocol page (src/docs, own chunk).
const DocsPage = page(() => import('./docs/DocsPage'), 'DocsPage')
const ProtocolPage = page(() => import('./docs/ProtocolPage'), 'ProtocolPage')
const docsFallback = <div style={{ minHeight: '100vh', background: '#0b0d10' }} aria-busy="true" />

// The landing lives in src/landing and is the only route outside the app
// shell. It is loaded on demand, so /app visitors never download it.
const VerifyTxPage = lazy(() => retryImport(() => import('./pages/VerifyTxPage')))
const LandingPage = lazy(() =>
  retryImport(() => import('./landing/LandingPage')).then((m) => ({ default: (m as { LandingPage?: React.ComponentType }).LandingPage ?? (m as { default: React.ComponentType }).default })),
)

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 10_000,
    },
  },
})

// Scroll rules. A route change resets the scroll to the top, unless the URL
// carries a hash whose target exists (landing anchors such as #how). Moving
// inside one app page (a different invoice on /app/pay, a filter change on
// /app/invoices) does not scroll: only a change of page family does.
export function routeFamily(pathname: string): string {
  const m = /^\/app\/[^/]+/.exec(pathname)
  return m ? m[0] : pathname
}

function ScrollToTop() {
  const { pathname, hash } = useLocation()
  const prev = useRef<{ family: string; hash: string } | null>(null)
  useEffect(() => {
    const family = routeFamily(pathname)
    const before = prev.current
    prev.current = { family, hash }
    if (before && before.family === family && before.hash === hash) return
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
      return
    }
    // The target may mount late (a lazy route, then data above it grows the page): look for it every 100 ms for up to 8 s,
    // then re-place it a few times while the layout settles. A wheel, touch or key press by the visitor stops all of it.
    let stopped = false
    let tries = 0
    const timers: number[] = []
    const stop = () => { stopped = true }
    const events = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const
    events.forEach((ev) => window.addEventListener(ev, stop, { passive: true, once: true }))
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
    const find = (): HTMLElement | null => {
      try { return document.querySelector(hash) as HTMLElement | null } catch { return null }
    }
    const place = (el: HTMLElement) => {
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'start' })
    }
    const poll = () => {
      if (stopped) return
      const el = find()
      if (el) {
        place(el)
        for (const ms of [250, 700, 1500, 3000]) {
          timers.push(window.setTimeout(() => { const e2 = find(); if (!stopped && e2) place(e2) }, ms))
        }
        return
      }
      if (tries < 80) { tries += 1; timers.push(window.setTimeout(poll, 100)) }
    }
    poll()
    return () => {
      stopped = true
      timers.forEach((t) => window.clearTimeout(t))
      events.forEach((ev) => window.removeEventListener(ev, stop))
    }
  }, [pathname, hash])
  return null
}

// ---- legacy redirects (each one is a single replace, mapped once) ----

/** The seller part of a legacy link: ?seller=<address>, else "1" (the API
    default), which the app resolves against /api/config. */
function legacySeller(params: URLSearchParams): string {
  // No seller named: the number alone can name two invoices, so the app resolves it against the registry list.
  return params.get('seller') || 'any'
}

function legacyPayable(params: URLSearchParams): number | null {
  const n = Number.parseInt(params.get('payable') ?? '', 10)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Old pay-flow tab + payable -> the new route. */
export function legacyPayTarget(params: URLSearchParams, hash = ''): string {
  const id = legacyPayable(params)
  const seller = encodeURIComponent(legacySeller(params))
  const tab = params.get('tab')
  if (tab === 'try') return '/app/proof/break'
  if (id && tab === 'receipt') return `/app/receipt/${seller}/${id}`
  void hash
  return '/app'
}

function LegacyDashboard() {
  const [params] = useSearchParams()
  const { hash } = useLocation()
  return <Navigate to={legacyPayTarget(params, hash)} replace />
}

function LegacyDashboardPay() {
  const [params] = useSearchParams()
  return <Navigate to={legacyPayTarget(params)} replace />
}

function LegacyReceipt() {
  const { payableId } = useParams()
  const [params] = useSearchParams()
  const id = Number.parseInt(payableId ?? '', 10)
  if (!Number.isFinite(id) || id <= 0) return <Navigate to="/app" replace />
  return <Navigate to={`/app/receipt/${encodeURIComponent(legacySeller(params))}/${id}`} replace />
}

function KeepSearch({ to }: { to: string }) {
  const { search, hash } = useLocation()
  return <Navigate to={`${to}${search}${hash}`} replace />
}
const OldTo = KeepSearch

function LegacyAge() {
  const { search } = useLocation()
  return <Navigate to={`/app/proof/age${search}`} replace />
}

// "/?payable=N" links (shared before v9) go straight to the pay screen.
function LandingRoute() {
  const [params] = useSearchParams()
  const id = legacyPayable(params)
  if (id) return <Navigate to={`/app/receipt/${encodeURIComponent(legacySeller(params))}/${id}`} replace />
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', background: '#f1f3f8' }} aria-busy="true" />}>
      <LandingPage />
    </Suspense>
  )
}

/** /app: the new dashboard behind its flag (?dash=1), the Run-it flow otherwise. */
function AppIndex() {
  const { search } = useLocation()
  // R20: /app is the dashboard (overview first). Invoice and payable links, and ?dash=0, keep the classic run page.
  const q = new URLSearchParams(search)
  const runLink = q.has('invoice') || q.has('payable') || q.has('tab')
  if (runLink) return <RunPage />
  // R21: old dashboard links that asked for the wizard or the company checklist go to the guided path.
  if (q.get('claim') === '1' || q.get('flow') === '1') return <Navigate to={{ pathname: '/app/guide', search }} replace />
  return dashEnabled(search) ? <OverviewPage /> : <RunPage />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingRoute />} />
      <Route path="/faq" element={<Navigate to={{ pathname: '/how', hash: 'faq' }} replace />} />
      <Route path="/how" element={<HowPage />} />
      <Route path="/proof" element={<ProofLandingPage />} />
      <Route path="/for-judges" element={<JudgesLandingPage />} />
      <Route path="/docs" element={<Suspense fallback={docsFallback}><DocsPage /></Suspense>} />
      <Route path="/docs/:slug" element={<Suspense fallback={docsFallback}><DocsPage /></Suspense>} />
      <Route path="/protocol" element={<Suspense fallback={docsFallback}><ProtocolPage /></Suspense>} />
      <Route path="/mainnet" element={<Suspense fallback={<div style={{ minHeight: '100vh', background: '#f4f6fb' }} aria-busy="true" />}><MainnetPage /></Suspense>} />
      <Route path="/audit" element={<Suspense fallback={<div style={{ minHeight: '100vh', background: '#f4f6fb' }} aria-busy="true" />}><AuditPage /></Suspense>} />
      <Route path="/controls" element={<Suspense fallback={<div style={{ minHeight: '100vh', background: '#f4f6fb' }} aria-busy="true" />}><ControlsPage /></Suspense>} />
      <Route path="/claim" element={<Suspense fallback={<div style={{ minHeight: '100vh', background: '#f4f6fb' }} aria-busy="true" />}><ClaimPage /></Suspense>} />
      <Route path="/accountability" element={<Suspense fallback={<div style={{ minHeight: '100vh', background: '#f4f6fb' }} aria-busy="true" />}><AccountabilityPage /></Suspense>} />
      <Route path="/accountability/:tx" element={<Suspense fallback={<div style={{ minHeight: '100vh', background: '#f4f6fb' }} aria-busy="true" />}><AccountabilityPage /></Suspense>} />
      <Route path="/verify/:tx" element={<Suspense fallback={<div style={{ minHeight: '100vh', background: '#fff' }} aria-busy="true" />}><VerifyTxPage /></Suspense>} />
      <Route path="/try" element={<Suspense fallback={<div style={{ minHeight: '100vh', background: '#f7f7f8' }} aria-busy="true" />}><TryTour /></Suspense>} />
      <Route path="/demo" element={<Suspense fallback={<div style={{ minHeight: '100vh', background: '#0e1219' }} aria-busy="true" />}><DemoPage /></Suspense>} />
      <Route path="/app" element={<AppShell />}>
        <Route index element={<AppIndex />} />
        {/* 5 sections (momo t103u): Home · Pay · Get paid · Agents · Proof, each with URL-addressable sub-tabs. */}
        <Route path="pay" element={<DashPage />} />
        <Route path="pay/check" element={<CheckPage />} />
        <Route path="pay/agents" element={<PaymentsPage />} />
        <Route path="pay/:seller/:id" element={<OldTo to="/app" />} />
        <Route path="pay/*" element={<OldTo to="/app" />} />
        <Route path="get-paid" element={<DashPage />} />
        <Route path="get-paid/sell" element={<SellPage />} />
        <Route path="get-paid/books" element={<BooksPage />} />
        <Route path="guide" element={<DashPage />} />
        <Route path="agents" element={<RunPage />} />
        <Route path="agents/tools" element={<AgentsToolsPage />} />
        <Route path="agents/x402" element={<X402Page />} />
        <Route path="proof" element={<ReceiptsPage />} />
        <Route path="proof/vault" element={<VaultPage />} />
        <Route path="proof/quantum" element={<QuantumPage />} />
        <Route path="proof/history" element={<HistoryPage />} />
        <Route path="proof/ledger" element={<LedgerPage />} />
        <Route path="proof/agent" element={<AgentPage />} />
        <Route path="proof/break" element={<BreakPage />} />
        <Route path="proof/judges" element={<JudgesPage />} />
        <Route path="proof/age" element={<AgeProofPage />} />
        <Route path="proof/census" element={<CensusPage />} />
        <Route path="mainnet" element={<MainnetPage />} />
        <Route path="receipt/*" element={<ReceiptPage />} />
        {/* Old addresses keep working: each goes to its new home (search and hash kept). */}
        <Route path="check" element={<OldTo to="/app/pay/check" />} />
        <Route path="payments" element={<OldTo to="/app/pay/agents" />} />
        <Route path="wallet" element={<OldTo to="/app/pay" />} />
        <Route path="get-verified" element={<OldTo to="/app/get-paid" />} />
        <Route path="sell" element={<OldTo to="/app/get-paid/sell" />} />
        <Route path="books" element={<OldTo to="/app/get-paid/books" />} />
        <Route path="run" element={<OldTo to="/app/agents" />} />
        <Route path="x402" element={<OldTo to="/app/agents/x402" />} />
        <Route path="proof/x402" element={<OldTo to="/app/agents/x402" />} />
        <Route path="receipts" element={<OldTo to="/app/proof" />} />
        <Route path="vault" element={<OldTo to="/app/proof/vault" />} />
        <Route path="agent" element={<OldTo to="/app/proof/agent" />} />
        <Route path="break" element={<OldTo to="/app/proof/break" />} />
        <Route path="break-it" element={<OldTo to="/app/proof/break" />} />
        <Route path="overview" element={<OldTo to="/app" />} />
        <Route path="judges" element={<OldTo to="/app/proof/judges" />} />
        <Route path="age" element={<KeepSearch to="/app/proof/age" />} />
        <Route path="invoices" element={<OldTo to="/app" />} />
        <Route path="home" element={<OldTo to="/app" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route path="/p/:account" element={<Suspense fallback={<div style={{ minHeight: '100vh', background: '#f1f3f8' }} aria-busy="true" />}><PayeePage /></Suspense>} />
      <Route path="/dashboard" element={<LegacyDashboard />} />
      <Route path="/dashboard/pay" element={<LegacyDashboardPay />} />
      <Route path="/judges" element={<Navigate to="/app/proof/judges" replace />} />
      <Route path="/quantum" element={<Navigate to="/app/proof/quantum" replace />} />
      <Route path="/history" element={<Navigate to="/app/proof/history" replace />} />
      <Route path="/receipt" element={<Navigate to="/app" replace />} />
      <Route path="/receipt/:payableId" element={<LegacyReceipt />} />
      <Route path="/verify-age" element={<LegacyAge />} />
      <Route path="*" element={<AppShell />}>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ScrollToTop />
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  )
}
