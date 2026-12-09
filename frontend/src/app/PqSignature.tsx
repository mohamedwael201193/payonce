// Post-quantum signed record of who was paid, and why, for one payment.
// Everything comes from the live API (/api/pq/receipts, /api/pq/receipt/:tx, /api/pq/key); the two
// post-quantum signatures (ML-DSA-65 + SLH-DSA) are verified in this browser by verifyInBrowser.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { WalletApiError, walletApi } from '../wallet/api'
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
      // Stop after about a minute: the record is issued within seconds of a payment, or not at all.
      return q.state.dataUpdateCount < 20 ? 3_000 : false
    },
  })

const HEX64 = /^[0-9a-f]{64}$/i

/** Load the post-quantum signed record for any of the given payment transaction hashes (by tx, not only the latest-index list). */
export function usePqVerify(txs: string[]) {
  const wanted = txs.map((t) => t.toLowerCase()).filter((t) => HEX64.test(t))
  const list = usePqReceipts({ pollUntilTxs: wanted })
  const rc = useQuery({
    queryKey: ['pq-receipt-any', wanted.join(',')],
    enabled: wanted.length > 0,
    retry: 1,
    staleTime: 15_000,
    refetchInterval: (q) => (q.state.data || q.state.dataUpdateCount >= 20 ? false : 3_000),
    queryFn: async () => {
      for (const tx of wanted) {
        try {
          return await walletApi<PqReceipt>(`/api/pq/receipt/${tx}`)
        } catch (e) {
          if (e instanceof WalletApiError && e.status === 404) continue
          throw e
        }
      }
      return null
    },
  })
  const fromList = list.data?.items.find((i) => wanted.includes(i.tx.toLowerCase())) ?? null
  const hitTx = (rc.data?.record?.payment?.tx ?? fromList?.tx ?? '').toLowerCase()
  const hit = hitTx ? { tx: hitTx, seq: rc.data?.ledger?.seq ?? fromList?.seq ?? 0, name: rc.data?.record?.verdict?.verified_name ?? fromList?.name ?? null, verdict: rc.data?.record?.verdict?.verdict ?? fromList?.verdict ?? '', at: rc.data?.record?.attested_at ?? fromList?.at ?? '' } : null
  const key = useQuery({ queryKey: ['pq-key'], queryFn: () => walletApi<PqKey>('/api/pq/key'), staleTime: 3_600_000 })
  const receipt = useQuery({
    queryKey: ['pq-receipt', hit?.tx],
    enabled: !!hit && !rc.data,
    retry: 1,
    queryFn: () => walletApi<PqReceipt>(`/api/pq/receipt/${hit!.tx}`),
    staleTime: 3_600_000,
  })
  const packed = rc.data ?? receipt.data
  const rows = useQuery({
    queryKey: ['pq-verify', hit?.tx, !!key.data, !!packed],
    enabled: !!packed && !!key.data,
    queryFn: () => verifyInBrowser(packed!, key.data!, walletProxyStatus),
  })
  return { list, hit, rc: { ...receipt, data: packed }, rows }
}

export function PqSignatureRow({ txs }: { txs: string[] }) {
  const [asked, setAsked] = useState(false)
  const { list, hit, rc, rows } = usePqVerify(txs)
  if (list.isLoading && !hit) return null
  if (!hit) {
    // Never show "not issued yet" — the record is issued on the receipt path.
    return (list.isFetching || list.isLoading) ? (
      <p className="pqs pqs--wait" data-testid="pq-row">
        <ShieldCheck size={16} aria-hidden /> Signing the record of who was paid, and why…
      </p>
    ) : null
  }
  const all = rows.data ?? []
  const kept = all.filter(survives)
  const ok = kept.length > 0 && kept.every((r) => r.ok)
  const algs = (rc.data?.signatures ?? []).map((s) => s.alg).join(' + ')
  const cmd = `npx payonce-pq-verify receipt --tx ${hit.tx}`
  return (
    <div className={`pqs ${asked && rows.data ? (ok ? 'is-ok' : 'is-bad') : ''}`} data-testid="pq-row">
      <ShieldCheck size={16} aria-hidden />
      <span className="pqs__txt">
        <b>Record post-quantum signed (ML-DSA){asked && rows.data ? (ok ? ' ✓' : ' ✗') : ''}</b>{' '}
        {asked && rows.data
          ? ok
            ? `${kept.length} of ${kept.length} post-quantum checks pass (${algs || 'ML-DSA-65 + SLH-DSA'}), verified in your browser. Ledger seq ${rc.data?.ledger.seq}.`
            : 'A post-quantum check of this record did not pass. Open the PQ Bridge for every row.'
          : `The record of who was paid, and why, is post-quantum signed (${algs || 'ML-DSA-65 + SLH-DSA'}); the history roots that cover it use SLH-DSA-SHA2-192s.`}
      </span>
      {!asked ? (
        <button type="button" className="pqs__btn" onClick={() => setAsked(true)} data-testid="pq-verify">verify</button>
      ) : !rows.data ? <span className="pqs__wait">Verifying…</span> : (
        <><Link className="pqs__btn" to={`/app/proof/quantum?tx=${hit.tx}`}>Details</Link> <Link className="pqs__btn" to="/app/proof/history">History</Link></>
      )}
      <code className="pqs__cmd" data-testid="pq-verify-cmd">{cmd}</code>
    </div>
  )
}
