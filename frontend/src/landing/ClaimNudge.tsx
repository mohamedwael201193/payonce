// Shown under every "Not possible" verdict: the one-step way out. The owner of the account proves the name from the
// wallet at /claim; the payer then gets a real answer. Outside user #1 did exactly this (testnet binding 8d863161…).
import { Link } from 'react-router-dom'

export const OUTSIDE_BINDING_TX = '8d863161daa763f3e14840729a9e9502119c2d4bab9d1bec98f871ee2d4976b5'

export function ClaimNudge({ className = '' }: { className?: string }) {
  return (
    <p className={`po-claim-nudge ${className}`.trim()} data-testid="claim-nudge">
      <b>Own this account?</b> Claim its name in three steps, 0 CCD for the payee (sponsored): <Link to="/claim">connect your wallet at /claim</Link>, reveal only the legal name, and the next check answers Match. An outside user did this from their own wallet on 3 Dec 2026 (<a href={`https://ccdexplorer.io/testnet/transaction/${OUTSIDE_BINDING_TX}`} target="_blank" rel="noreferrer">binding 8d863161…</a>), and the check on that account now returns Match.
    </p>
  )
}

/** What to do next, by verdict: claim only where no name is bound; a name that does not match is a fix on the invoice side. */
export function VerdictNext({ verdict }: { verdict: string | null | undefined }) {
  if (verdict === 'UNVERIFIED') return <ClaimNudge />
  if (verdict === 'NO_MATCH' || verdict === 'MISMATCH') {
    return <p className="po-claim-nudge po-claim-nudge--check" data-testid="check-invoice-name"><b>Check the name on the invoice.</b> The account is bound to a different name, so the payment is refused and never goes to that account.</p>
  }
  if (verdict === 'CLOSE_MATCH') {
    return <p className="po-claim-nudge po-claim-nudge--check" data-testid="check-invoice-name"><b>Check the name on the invoice.</b> The account is bound to a different name, so the payment is held until the invoice and the registered name agree.</p>
  }
  return null
}
