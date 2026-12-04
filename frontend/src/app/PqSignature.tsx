// Post-quantum signature status for one payment, and a live count of PQ receipts.
// Everything comes from the live API (/api/pq/receipts, /api/pq/receipt/:tx, /api/pq/key); the two
// post-quantum signatures (ML-DSA-65 + SLH-DSA) are verified in this browser by verifyInBrowser.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { walletApi } from '../wallet/api'
import { survives, verifyInBrowser, walletProxyStatus, type PqKey, type PqReceipt } from './pq'

export type PqListItem = { at: string; tx: string; seq: number; name: string | null; verdict: string }
export const usePqReceipts = (opts?: { pollUntilTxs?: string[] }) =>
  useQuery({
    queryKey: ['pq-receipts'],
    queryFn: () => walletApi<{ items: PqListItem[] }>('/api/pq/receipts'),
    staleTime: 15_000,
    retry: 1,
    refetchInterval: (q) => {
      const wanted = (opts?.pollUntilTxs ?? []).map((t) => t.toLowerCase())
      if (!wanted.length) return false
      const items = q.state.data?.items ?? []
      if (items.some((i) => wanted.includes(i.tx.toLowerCase()))) return false
      return 3_000
    },
  })

/** Find a PQ receipt for any of the given transaction hashes. */
export function usePqVerify(txs: string[]) {
  const list = usePqReceipts({ pollUntilTxs: txs })
  const wanted = txs.map((t) => t.toLowerCase())
  const hit = list.data?.items.find((i) => wanted.includes(i.tx.toLowerCase())) ?? null
  const key = useQuery({ queryKey: ['pq-key'], queryFn: () => walletApi<PqKey>('/api/pq/key'), staleTime: 3_600_000 })
  const rc = useQuery({ queryKey: ['pq-receipt', hit?.tx], enabled: !!hit, retry: 1, queryFn: () => walletApi<PqReceipt>(`/api/pq/receipt/${hit!.tx}`), staleTime: 3_600_000 })
  const rows = useQuery({
    queryKey: ['pq-verify', hit?.tx, !!key.data, !!rc.data],
    enabled: !!rc.data && !!key.data,
    queryFn: () => verifyInBrowser(rc.data!, key.data!, walletProxyStatus),
  })
  return { list, hit, rc, rows }
}

export function PqSignatureRow({ txs }: { txs: string[] }) {
  const [asked, setAsked] = useState(false)
  const { list, hit, rc, rows } = usePqVerify(txs)
  if (list.isLoading) return null
  if (!hit) {
    return list.data ? (
      <p className="pqs pqs--none" data-testid="pq-row">
        <ShieldCheck size={16} aria-hidden /> Post-quantum signatures for PayOnce payments are listed on the PQ Bridge. <Link to="/app/proof/quantum">See the PQ Bridge</Link>
      </p>
    ) : null
  }
  const all = rows.data ?? []
  const kept = all.filter(survives)
  const ok = kept.length > 0 && kept.every((r) => r.ok)
  const algs = (rc.data?.signatures ?? []).map((s) => s.alg).join(' + ')
  return (
    <div className={`pqs ${asked && rows.data ? (ok ? 'is-ok' : 'is-bad') : ''}`} data-testid="pq-row">
      <ShieldCheck size={16} aria-hidden />
      <span className="pqs__txt">
        <b>PQ signature{asked && rows.data ? (ok ? ' ✓' : ' ✗') : ''}</b>{' '}
        {asked && rows.data
          ? ok
            ? `${kept.length} of ${kept.length} post-quantum checks pass (${algs || 'ML-DSA-65 + SLH-DSA'}), verified in your browser. Ledger seq ${rc.data?.ledger.seq}.`
            : 'A post-quantum check did not pass. Open the PQ Bridge for every row.'
          : `${algs || 'ML-DSA-65 + SLH-DSA'}, anchored on Concordium.`}
      </span>
      {!asked ? (
        <button type="button" className="pqs__btn" onClick={() => setAsked(true)} data-testid="pq-verify">verify</button>
      ) : !rows.data ? <span className="pqs__wait">Verifying…</span> : (
        <Link className="pqs__btn" to={`/app/proof/quantum?tx=${hit.tx}`}>Details</Link>
      )}
    </div>
  )
}
