// /app/vault: "Break the Vault". Live CPQR-1 vault state (GET /api/cpqr/vault), the refused attempts recorded on chain
// (GET /api/cpqr/attempts) and an interactive tamper check (POST /api/cpqr/verify).
import { useQuery } from '@tanstack/react-query'
import { VAULT, VAULT_CCDSCAN } from '../docs/data'
import { BookOpen, ExternalLink } from 'lucide-react'
import { useDocumentTitle } from '../app/hooks'
import { PageHeader } from '../app/ui'
import { fetchCpqrAttempts, fetchCpqrVault } from './cpqr'
import { TryBreak } from './TryBreak'
import { PllMigration, CPQR_ONE_LINE } from '../components/pq/PllMigration'
import './vault.css'

export const CPQR_SPEC = 'https://github.com/mohamedwael201193/payonce/blob/main/docs/CPQR-1.md'
export const CPQR_CHALLENGE = 'https://github.com/mohamedwael201193/payonce/blob/main/docs/challenge/BREAK_THE_VAULT.md'
const EXPLORER_TX = 'https://ccdexplorer.io/testnet/transaction/'
const short = (s: string, a = 6, b = 4) => (s.length > a + b + 1 ? `${s.slice(0, a)}…${s.slice(-b)}` : s)
const when = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC'
}
const REASON: Record<string, string> = {
  BadSignature: 'Post-quantum signature did not verify',
  LeafUsed: 'One-time key already used',
  LeafOutOfOrder: 'One-time key out of order',
  LockNotOpen: 'Lock already released',
  PayeeNotInBook: 'Payee has no VoP Match in the book',
}

export function VaultPage() {
  useDocumentTitle('Break the Vault - PayOnce')
  const vault = useQuery({ queryKey: ['cpqr-vault'], queryFn: fetchCpqrVault, refetchInterval: 60_000, retry: 2 })
  const att = useQuery({ queryKey: ['cpqr-attempts'], queryFn: fetchCpqrAttempts, refetchInterval: 60_000, retry: 2 })
  const v = vault.data
  const rows = att.data?.refused ?? []
  const num = (n: number | undefined) => (n == null ? '…' : n.toLocaleString('en-US'))
  return (
    <div className="vt" data-testid="vault-page">
      <PageHeader title="Break the Vault" lead="A testnet release-condition contract holding a small test balance (100 testnet CCD in a reference lock). It releases it only for a hash-based signature from the owner's registered key, checked on chain. A valid signature always consumes its one-time key." />
      <p className="vt-scope" data-testid="cpqr-one-line">{CPQR_ONE_LINE}</p>
      <div className="vt-kpis" data-testid="vault-kpis">
        <div className="vt-kpi"><small>In the vault</small><b>{v ? `${num(v.balance_ccd)} CCD` : '…'}</b></div>
        <div className="vt-kpi"><small>Refused attempts</small><b>{num(v?.stats.refused_attempts)}</b></div>
        <div className="vt-kpi"><small>Releases</small><b>{num(v?.stats.releases)}</b></div>
        <div className="vt-kpi"><small>One-time keys left</small><b>{num(v?.pq_key.one_time_keys_left)}</b></div>
      </div>
      <PllMigration />
      {vault.isError ? <p className="vt-scope" role="status">The vault could not be read right now. <button type="button" className="vt-btn vt-btn--ghost" onClick={() => vault.refetch()}>Retry</button></p> : null}
      <section className="sx-card" aria-labelledby="vt-root-h">
        <h2 id="vt-root-h" className="text-[17px] font-bold">The published post-quantum root</h2>
        <div className="vt-root" data-testid="vault-root">
          <span>Vault <code>{v?.vault ?? VAULT}</code> (CPQR-1.1) on Concordium testnet · <a href={VAULT_CCDSCAN} target="_blank" rel="noreferrer">CCDScan</a></span>
          <span>Root <code>{v ? short(v.pq_key.root, 10, 8) : '…'}</code></span>
          <span>WOTS+ w=16 · SHA-256 · height {v?.pq_key.height ?? '…'}</span>
        </div>
        <ol className="vt-how mt-3">
          <li>The owner registers a hash-based key root with proof of possession.</li>
          <li>Every release names the lock, payee and amount, and is signed by the next one-time key.</li>
          <li>The contract checks the signature first and spends that one-time key, then the lock and the VoP Match, before any CCD moves.</li>
          <li>The last key is kept for rotation, and every digest includes the network, so a testnet signature is useless on mainnet.</li>
        </ol>
      </section>
      <section className="sx-card" aria-labelledby="vt-att-h">
        <h2 id="vt-att-h" className="text-[17px] font-bold">Attempts refused on chain</h2>
        <div className="vt-table-wrap">
          <table className="vt-table" data-testid="vault-attempts">
            <thead><tr><th>When</th><th>Sender</th><th>Lock</th><th>Refused because</th><th>Tx</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.tx}>
                  <td>{when(r.at)}</td>
                  <td><code>{short(r.sender)}</code></td>
                  <td>{r.lock_id}</td>
                  <td>{REASON[r.reason] ?? r.reason} <small>({r.code} {r.reason})</small></td>
                  <td><a href={EXPLORER_TX + r.tx} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">{short(r.tx, 8, 6)} <ExternalLink size={13} aria-hidden /></a></td>
                </tr>
              ))}
              {!rows.length ? <tr><td colSpan={5}>{att.isLoading ? 'Loading attempts…' : att.isError ? 'Attempts could not be read right now.' : 'No refused attempts recorded yet.'}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
      <section className="sx-card" id="try" aria-labelledby="vt-try-h">
        <h2 id="vt-try-h" className="text-[17px] font-bold">Try to break it</h2>
        <TryBreak />
        <div className="vt-actions mt-4">
          <a className="vt-btn vt-btn--ghost" href={CPQR_CHALLENGE} target="_blank" rel="noreferrer">Challenge rules <ExternalLink size={14} aria-hidden /></a>
          <a className="vt-btn vt-btn--ghost" href={CPQR_SPEC} target="_blank" rel="noreferrer" data-testid="vault-spec"><BookOpen size={15} aria-hidden /> Read the CPQR-1 spec</a>
        </div>
      </section>
      <p className="vt-scope">Scope: the release authorization is post-quantum. The vault releases held CCD only for a hash-based post-quantum signature (WOTS+ w=16, SHA-256, Merkle tree of one-time keys) verified on chain by the Concordium contract, to a payee with a recorded VoP Match.</p>
      <p className="vt-foot">CPQR-1 reference implementation by PayOnce, built by devmo.</p>
    </div>
  )
}
