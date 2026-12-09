// App information architecture (momo t103u): exactly 5 sidebar items, each with URL-addressable in-page sub-tabs.
import { Bot, Home, Receipt, Send, Wallet, type LucideIcon } from 'lucide-react'

export interface SubTab { to: string; label: string; also?: RegExp[] }
export interface Section { id: 'home' | 'pay' | 'get-paid' | 'agents' | 'proof'; to: string; label: string; icon: LucideIcon; tabs: SubTab[]; match: RegExp }

export const SECTIONS: Section[] = [
  { id: 'home', to: '/app', label: 'Home', icon: Home, match: /^\/app\/?$/, tabs: [] },
  {
    id: 'pay', to: '/app/pay', label: 'Pay', icon: Send, match: /^\/app\/pay(\/|$)/,
    tabs: [
      { to: '/app/pay', label: 'Pay an invoice' },
      { to: '/app/pay/check', label: 'Check a payee' },
      { to: '/app/pay/agents', label: 'Agent payments' },
    ],
  },
  {
    id: 'get-paid', to: '/app/get-paid', label: 'Get paid', icon: Wallet, match: /^\/app\/(get-paid|guide)(\/|$|\?)/,
    tabs: [
      { to: '/app/get-paid', label: 'Get verified' },
      { to: '/app/get-paid/sell', label: 'Sell checks' },
      { to: '/app/get-paid/books', label: 'Payee books' },
    ],
  },
  {
    id: 'agents', to: '/app/agents', label: 'Agents', icon: Bot, match: /^\/app\/agents(\/|$)/,
    tabs: [
      { to: '/app/agents', label: 'Run an agent' },
      { to: '/app/agents/tools', label: 'MCP and SDK' },
      { to: '/app/agents/x402', label: 'x402' },
    ],
  },
  {
    id: 'proof', to: '/app/proof', label: 'Proof', icon: Receipt, match: /^\/app\/proof(\/|$)/,
    tabs: [
      { to: '/app/proof', label: 'Receipts' },
      { to: '/app/proof/judges', label: 'Judges', also: [/^\/app\/proof\/break/] },
      { to: '/app/proof/quantum', label: 'Post-quantum' },
      { to: '/app/proof/history', label: 'History witness' },
      { to: '/app/proof/agent', label: 'Agent run' },
      { to: '/app/proof/ledger', label: 'More proof', also: [/^\/app\/proof\/(vault|census|age)/] },
    ],
  },
]

/** Old addresses → their new home. Applied by the router (and mirrored in vercel.json where Vercel must answer). */
export const OLD_TO_NEW: Record<string, string> = {
  '/app/check': '/app/pay/check',
  '/app/payments': '/app/pay/agents',
  '/app/wallet': '/app/pay',
  '/app/get-verified': '/app/get-paid',
  '/app/sell': '/app/get-paid/sell',
  '/app/books': '/app/get-paid/books',
  '/app/run': '/app/agents',
  '/app/x402': '/app/agents/x402',
  '/app/proof/x402': '/app/agents/x402',
  '/app/receipts': '/app/proof',
  '/app/vault': '/app/proof/vault',
}

export function sectionFor(pathname: string): Section | undefined {
  return SECTIONS.find((s) => s.match.test(pathname))
}
export function tabIsCurrent(t: SubTab, pathname: string): boolean {
  const p = pathname.replace(/\/$/, '')
  return p === t.to || !!t.also?.some((re) => re.test(p))
}
