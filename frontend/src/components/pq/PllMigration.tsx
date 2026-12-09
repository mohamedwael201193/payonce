// CPQR as a release condition, and its path to Protocol-Level Locks. Plain and accurate: the testnet reference vault
// holds a small test balance today; the payment path never touches it; the production shape is a PLT lock.
export const CPQR_ONE_LINE = 'A testnet release-condition contract that holds a small test balance until a post-quantum release signature is verified. It is never on the payment path. Migration: a PLT lock under Enhanced Protocol-Level Locks (Concordium roadmap, January to March 2027).'

export function PllMigration() {
  return (
    <aside className="pll-box" data-testid="pll-migration" aria-label="Migration to Protocol-Level Locks">
      <h3>Migration to Protocol-Level Locks (PLL)</h3>
      <div className="pll-box__cols">
        <div>
          <h4>Today, on testnet</h4>
          <ul>
            <li>The reference vault is a release-condition contract holding a small test balance (a public bounty).</li>
            <li>It releases only for a hash-based post-quantum signature that the contract verifies on chain.</li>
            <li>PayOnce’s payment contract is separate: <code>pay_ccd</code> forwards in the same transaction and keeps nothing.</li>
          </ul>
        </div>
        <div>
          <h4>Under Enhanced PLL (roadmap Jan–Mar 2027)</h4>
          <ul>
            <li>The funds stay in the owner’s account as a lock on a Protocol-Level Token.</li>
            <li>A lock names its recipients, holds PLTs only, has an expiry, and each lock function is granted to a smart contract.</li>
            <li>The CPQR check becomes that contract’s true-or-false answer, so no contract holds the funds.</li>
          </ul>
        </div>
      </div>
      <p className="pll-box__fine">No mainnet vault and no new funds are involved. The lock fields listed are the ones Concordium has published: recipients, PLTs only, expiry, grants.</p>
    </aside>
  )
}
