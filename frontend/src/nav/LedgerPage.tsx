// /app/proof/ledger: the proof hub (every claim with its transaction) under the "Ledger and attacks" sub-tab.
import { ProofPage } from '../app/pages/ProofPage'
import { LedgerNav } from './LedgerNav'

export function LedgerPage() {
  return (
    <>
      <LedgerNav />
      <ProofPage />
    </>
  )
}
