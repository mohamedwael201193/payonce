import { SideWallet } from '../shell/SideWallet'
import { WalletProvider } from '../wallet/WalletContext'
// R21: the S1 light app shell. A white left sidebar (orange-red active pill) with Overview, Check a payee,
// Agent payments, Receipts, Payee books and Proof (Quantum, Judges, Agent run); at the bottom a live
// Concordium testnet status from /api/status, Reset demo and Back to site. On phones the sidebar becomes a
// slide-in drawer opened from a slim top bar, plus a bottom nav for the four main pages.
// A thin orange gradient bar runs along the top. Route changes swap only the <Outlet/>.
import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { ArrowLeft, Menu, RotateCcw, X } from 'lucide-react'
import { LogoMark } from '../components/Logo'
import { Skeleton } from './ui'
import { resetDemoStorage } from '../dash/Overview'
import { useStatus } from '../shell/shellData'
import './app.css'
import { SECTIONS, sectionFor } from '../nav/sections'
import { SubTabs } from '../nav/SubTabs'
import { LedgerNav } from '../nav/LedgerNav'
import './shell.css'

function PageFallback() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading the page" data-testid="page-fallback">
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-40 w-full" />
    </div>
  )
}

export const TITLES: [RegExp, string][] = [
  [/^\/app\/?$/, 'Home'],
  [/^\/app\/pay\/check/, 'Check a payee'],
  [/^\/app\/pay\/agents/, 'Agent payments'],
  [/^\/app\/pay/, 'Pay an invoice'],
  [/^\/app\/get-paid\/sell/, 'Sell checks'],
  [/^\/app\/get-paid\/books/, 'Payee books'],
  [/^\/app\/get-paid/, 'Get verified'],
  [/^\/app\/guide/, 'Guided path'],
  [/^\/app\/agents\/tools/, 'MCP and SDK'],
  [/^\/app\/agents\/x402/, 'x402'],
  [/^\/app\/agents/, 'Run an agent'],
  [/^\/app\/proof\/vault/, 'Break the Vault'],
  [/^\/app\/proof\/quantum/, 'Proof · Quantum'],
  [/^\/app\/proof\/ledger/, 'Ledger and attacks'],
  [/^\/app\/proof\/judges/, 'Proof · Judges'],
  [/^\/app\/proof\/break/, 'Proof · Try to break it'],
  [/^\/app\/proof\/agent/, 'Proof · Agent run'],
  [/^\/app\/proof\/age/, 'Age proof (18+)'],
  [/^\/app\/proof\/census/, 'Census'],
  [/^\/app\/receipt\//, 'Receipt'],
  [/^\/app\/proof/, 'Receipts'],
]

/** Routes whose page renders its own h1: the shell does not add a second one. */
const OWN_H1 = /^\/app\/(proof\/(vault|quantum|ledger|agent|break|judges|age|census)|guide|pay$|get-paid$|get-paid\/sell|agents$|receipt\/)/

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

function SidebarBody({ onNavigate, mobile = false }: { onNavigate?: () => void; mobile?: boolean }) {
  const { pathname } = useLocation()
  const here = sectionFor(pathname)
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
      <nav className="sx-nav" aria-label="App">
        <ul>
          {SECTIONS.map((n) => {
            const on = here?.id === n.id
            return (
              <li key={n.id}>
                <Link to={n.to} className={`sx-item${on ? ' active' : ''}`} aria-current={on ? 'page' : undefined} onClick={onNavigate} data-section={n.id}>
                  <n.icon size={18} strokeWidth={1.9} aria-hidden />
                  <span>{n.label}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
      <div className="sx-foot">
        <SideWallet onNavigate={onNavigate} />
        <NetStatus />
        {mobile ? (
          <div className="sx-foot__row">
            <button type="button" className="sx-foot__btn" onClick={reset} data-testid="reset-demo" title="Clear saved progress in this browser">
              <RotateCcw size={16} aria-hidden /> Start over
            </button>
            <Link to="/" className="sx-foot__btn" onClick={onNavigate} data-testid="back-to-site">
              <ArrowLeft size={16} aria-hidden /> Back to site
            </Link>
          </div>
        ) : (
          <Link to="/" className="sx-foot__btn sx-foot__btn--quiet" onClick={onNavigate} data-testid="back-to-site">
            <ArrowLeft size={16} aria-hidden /> Back to site
          </Link>
        )}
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
              <SidebarBody onNavigate={() => setOpen(false)} mobile />
            </aside>
          </div>
        ) : null}
        <div className="sx-content">
          {OWN_H1.test(pathname) ? null : <header className="sx-head">
              <h1 className="sx-head__title">{title}</h1>
            </header>}
          <div className="sx-tabs"><SubTabs />{/^\/app\/proof\/(judges|break|agent|census|age)/.test(pathname) ? <LedgerNav /> : null}</div>
          <main id="main" className="sx-main">
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
        <nav className="sx-bnav" aria-label="Main pages">
          {SECTIONS.map((n) => {
            const on = sectionFor(pathname)?.id === n.id
            return (
              <Link key={n.id} to={n.to} className={`sx-bnav__item${on ? ' active' : ''}`} aria-current={on ? 'page' : undefined}>
                <n.icon size={20} strokeWidth={1.9} aria-hidden />
                <span>{n.label}</span>
              </Link>
            )
          })}
        </nav>
      </div>
    </MotionConfig>
  )
}
