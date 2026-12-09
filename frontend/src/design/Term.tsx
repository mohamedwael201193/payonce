// Plain-words glossary. <Term k="vop">VoP</Term> underlines a word with a dotted hairline; hover, focus or tap
// opens a one-sentence definition. Keyboard: Tab to it, Esc closes. No portal, no library.
import { useId, useState, type ReactNode } from 'react'
import './design.css'

export const GLOSS = {
  vop: ['Verification of Payee (VoP)', 'The check banks run before a transfer: does the name on the invoice belong to the account being paid? EU banks must run it from 9 Oct 2025. PayOnce runs it for AI agents, on chain.'],
  pvopq2: ['PVOPQ2', 'The format of a PayOnce post-quantum signed record: the payment and payee-binding block hashes plus the check verdict, signed with two post-quantum signatures (ML-DSA-65 and SLH-DSA).'],
  book: ['Payee book', 'A smart contract (here <13173,0> on testnet, <13172,0> for live runs) that lists which accounts a seller has bound as payees, by the payee’s own signature. Agents only pay accounts in the book.'],
  payable: ['Payable', 'An invoice registered on chain, with an amount and a payee. It can be paid exactly once; a second payment is refused by the contract.'],
  hold: ['New-payee hold', 'A waiting time after a payee is bound (90 s on testnet, 24 h or more in production), so a hijacked binding can be cancelled before any money moves.'],
  idp: ['Test IDP (Business)', 'Concordium’s testnet identity provider for companies. It issues a company identity whose legal name the wallet can prove without revealing anything else.'],
  agent: ['The payer agent', 'PayOnce’s reference agent: a program with its own testnet wallet that reads invoices, runs the payee check, and pays only on a Match.'],
  standin: ['PayOnce test name', '“PayOnce Labs” is a test name PayOnce declared for a testnet account. It is a testnet name record, declared by the seller and bound on chain by the account’s signature; devmo is bound with a Test IDP (Business) identity.'],
} as const
export type TermKey = keyof typeof GLOSS

export function Term({ k, children }: { k: TermKey; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const [title, text] = GLOSS[k]
  return (
    <span className={`pt-term${open ? ' is-open' : ''}`} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" className="pt-term__word" aria-describedby={id} aria-expanded={open}
        onClick={() => setOpen((v) => !v)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }}>
        {children ?? title}
      </button>
      <span role="tooltip" id={id} className="pt-term__tip"><b>{title}</b>{text}</span>
    </span>
  )
}
