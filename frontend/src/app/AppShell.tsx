import { SideWallet } from '../shell/SideWallet'
import { WalletProvider } from '../wallet/WalletContext'
// R21: the S1 light app shell. A white left sidebar (orange-red active pill) with Overview, Check a payee,
// Agent payments, Receipts, Payee books and Proof (Quantum, Judges, Agent run); at the bottom a live
// Concordium testnet status from /api/status, Reset demo and Back to site. On phones the sidebar becomes a
// slide-in drawer opened from a slim top bar, plus a bottom nav for the four main pages.
// A thin orange gradient bar runs along the top. Route changes swap only the <Outlet/>.
import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { ArrowLeft, BookOpen, Bot, ClipboardCheck, LayoutGrid, Menu, Receipt, RotateCcw, SearchCheck, ShieldCheck, X, Atom, Send, BadgeCheck, Play, Store, ListChecks, Shield } from 'lucide-react'
import { LogoMark } from '../components/Logo'
import { Skeleton } from './ui'
import { resetDemoStorage } from '../dash/Overview'
import { useStatus } from '../shell/shellData'
import './app.css'
import './shell.css'

function PageFallback() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading the page" data-testid="page-fallback">
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-40 w-full" />
    </div>
  )
}

const NAV = [
  { to: '/app', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/app/pay', label: 'Pay an invoice', icon: Send },
  { to: '/app/check', label: 'Check a payee', icon: SearchCheck },
  { to: '/app/get-verified', label: 'Get verified', icon: BadgeCheck },
  { to: '/app/payments', label: 'Agent payments', icon: Bot },
  { to: '/app/receipts', label: 'Receipts', icon: Receipt },
  { to: '/app/books', label: 'Payee books', icon: BookOpen },
  { to: '/app/run', label: 'Run an agent', icon: Play },
  { to: '/app/sell', label: 'Sell checks (x402)', icon: Store },
  { to: '/app/guide?flow=1', label: 'Guided wallet path', icon: ListChecks },
] as const

const PROOF = [
  { to: '/app/proof', label: 'All proof', icon: Shield },
  { to: '/app/proof/quantum', label: 'Quantum', icon: Atom },
  { to: '/app/proof/judges', label: 'Judges', icon: ClipboardCheck },
  { to: '/app/proof/agent', label: 'Agent run', icon: ShieldCheck },
  { to: '/app/proof/x402', label: 'x402 receipt', icon: Receipt },
  { to: '/app/proof/age', label: 'Age proof (18+)', icon: BadgeCheck },
] as const

export const TITLES: [RegExp, string][] = [
  [/^\/app\/?$/, 'Overview'],
  [/^\/app\/check/, 'Check a payee'],
  [/^\/app\/pay(?!ments)/, 'Pay an invoice'],
  [/^\/app\/get-verified/, 'Get verified'],
  [/^\/app\/guide/, 'Guided path'],
  [/^\/app\/payments/, 'Agent payments'],
  [/^\/app\/receipts/, 'Receipts'],
  [/^\/app\/receipt\//, 'Receipt'],
  [/^\/app\/books/, 'Payee books'],
  [/^\/app\/proof\/quantum/, 'Proof · Quantum'],
  [/^\/app\/proof\/judges/, 'Proof · Judges'],
  [/^\/app\/proof\/break/, 'Proof · Try to break it'],
  [/^\/app\/proof\/agent/, 'Proof · Agent run'],
  [/^\/app\/proof/, 'Proof'],
  [/^\/app\/run/, 'Run it'],
]

/** Routes whose page renders its own h1: the shell does not add a second one. */
const OWN_H1 = /^\/app\/(proof|guide|pay(?!ments)|get-verified|receipt\/)/

export function titleFor(pathname: string): string {
  return TITLES.find(([re]) => re.test(pathname))?.[1] ?? 'PayOnce'
}

/** Consecutive failed probes since the last good answer. A single slow upstream probe never flips the label. */
function useDebouncedTrouble(bad: boolean, key: string): boolean {
  const ref = useRef<{ key: string; n: number }>({ key: '', n: 0 })
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (ref.current.key === key) return
    ref.current = { key, n: bad ? ref.current.n + 1 : 0 }
    setShown(ref.current.n >= 2)
  }, [bad, key])
  return shown
}

function NetStatus() {
  const s = useStatus()
  const node = s.data?.checks.find((c) => c.id === 'testnet_node')
  const bad = s.isError || (!!s.data && (!s.data.ok || s.data.degraded || (!!node && !node.ok)))
  const key = s.isError ? `err-${s.errorUpdatedAt}` : s.data ? `ok-${s.dataUpdatedAt}` : ''
  const trouble = useDebouncedTrouble(bad, key)
  let tone: 'live' | 'slow' = 'live'
  let text = 'live'
  let title = 'Concordium testnet: the PayOnce API and the testnet node are answering'
  if (trouble) {
    tone = 'slow'
    text = 'node busy'
    title = 'One upstream check on Concordium testnet is slow right now. Saved copies are shown where a live read fails.'
  } else if (!s.data && !s.isError) { text = 'checking'; title = 'Checking /api/status' }
  return (
    <span className={`sx-net is-${tone}`} title={title} data-testid="side-net" data-tone={tone}>
      Concordium testnet <i aria-hidden /> <b>{text}</b>
    </span>
  )
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const proofOpen = pathname.startsWith('/app/proof')
  const reset = () => {
    resetDemoStorage()
    onNavigate?.()
    window.location.assign('/app')
  }
  return (
    <>
      <Link to="/" className="sx-brand" aria-label="PayOnce, back to the site" onClick={onNavigate}>
        <LogoMark size={28} />
        <span>PayOnce</span>
      </Link>
      <SideWallet onNavigate={onNavigate} />
      <nav className="sx-nav" aria-label="App">
        <ul>
          {NAV.map((n) => (
            <li key={n.to}>
              <NavLink to={n.to} end={'end' in n ? n.end : false} className="sx-item" onClick={onNavigate}>
                <n.icon size={18} strokeWidth={1.9} aria-hidden />
                <span>{n.label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
        <p className={`sx-group${proofOpen ? ' is-here' : ''}`}>Proof</p>
        <ul className="sx-sub">
          {PROOF.map((n) => (
            <li key={n.to}>
              <NavLink to={n.to} className="sx-item sx-item--sub" onClick={onNavigate}>
                <n.icon size={17} strokeWidth={1.9} aria-hidden />
                <span>{n.label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="sx-foot">
        <NetStatus />
        <button type="button" className="sx-foot__btn" onClick={reset} data-testid="reset-demo" title="Clear saved progress in this browser">
          <RotateCcw size={16} aria-hidden /> Start over
        </button>
        <Link to="/" className="sx-foot__btn" onClick={onNavigate} data-testid="back-to-site">
          <ArrowLeft size={16} aria-hidden /> Back to site
        </Link>
      </div>
    </>
  )
}

export function AppShell() {
  return <WalletProvider><AppShellInner /></WalletProvider>
}

function AppShellInner() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  const title = titleFor(pathname)
  return (
    <MotionConfig reducedMotion="user">
      <div className="po-app sx" data-testid="app-shell">
        <div className="sx-top" aria-hidden />
        <a href="#main" className="sh-skip">Skip to content</a>
        <aside className="sx-side" aria-label="App navigation">
          <SidebarBody />
        </aside>
        <header className="sx-mbar">
          <button type="button" className="sx-mbar__menu" aria-expanded={open} aria-controls="sx-drawer" aria-label="Open the menu" onClick={() => setOpen(true)} data-testid="open-drawer">
            <Menu size={22} aria-hidden />
          </button>
          <Link to="/app" className="sx-brand sx-brand--m"><LogoMark size={24} /><span>PayOnce</span></Link>
          <span className="sx-mbar__title">{title}</span>
        </header>
        {open ? (
          <div className="sx-drawer-wrap" role="dialog" aria-modal="true" aria-label="Menu">
            <button type="button" className="sx-scrim" aria-label="Close the menu" onClick={() => setOpen(false)} />
            <aside className="sx-side sx-side--drawer" id="sx-drawer">
              <button type="button" className="sx-drawer__x" aria-label="Close the menu" onClick={() => setOpen(false)}><X size={20} aria-hidden /></button>
              <SidebarBody onNavigate={() => setOpen(false)} />
            </aside>
          </div>
        ) : null}
        <div className="sx-content">
          {OWN_H1.test(pathname) ? null : <header className="sx-head">
              <h1 className="sx-head__title">{title}</h1>
            </header>}
          <main id="main" className="sx-main">
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
        <nav className="sx-bnav" aria-label="Main pages">
          {NAV.slice(0, 4).map((n) => (
            <NavLink key={n.to} to={n.to} end={'end' in n ? n.end : false} className="sx-bnav__item">
              <n.icon size={20} strokeWidth={1.9} aria-hidden />
              <span>{n.label === 'Check a payee' ? 'Check' : n.label === 'Agent payments' ? 'Payments' : n.label}</span>
            </NavLink>
          ))}
          <button type="button" className="sx-bnav__item" onClick={() => setOpen(true)} aria-label="More: books, proof, start over">
            <Menu size={20} aria-hidden />
            <span>More</span>
          </button>
        </nav>
      </div>
    </MotionConfig>
  )
}
