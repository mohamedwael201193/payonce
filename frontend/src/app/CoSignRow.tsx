// Co-signer approval on a receipt: which registry checks the co-signer read before it signed (live from the receipt API).
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ShieldCheck, Check } from 'lucide-react'
import { PUBLIC_API_BASE } from './verifier'

type CoSig = {
  approval_id: string
  signature_valid: boolean
  signed_at: string | null
  checks_summary: { registry_checked: boolean; payer_kind: 'agent' | 'wallet'; headline: string; passed: number; total: number; checks: Array<{ id: string; ok: boolean; label: string; detail?: string }>; finalized_block: string | null } | null
  ledger: { seq: number; entry_hash: string } | null
  root: { n: number; anchor_tx: string | null } | null
  root_status?: string
  verify_cli?: string
}

export function CoSignRow({ payableId, seller }: { payableId: number; seller?: string | null }) {
  const q = useQuery({
    queryKey: ['receipt-cosign', seller, payableId],
    queryFn: async () => {
      const r = await fetch(`${PUBLIC_API_BASE}/api/receipts/${payableId}${seller ? `?seller=${seller}` : ''}`)
      if (!r.ok) throw new Error(`receipt ${r.status}`)
      return (await r.json()) as { co_signature: CoSig | null }
    },
    staleTime: 60_000,
    retry: 1,
  })
  const cs = q.data?.co_signature
  if (!cs) return null
  const sum = cs.checks_summary
  return (
    <div className={`pqs cosign-card ${cs.signature_valid ? 'is-ok' : 'is-bad'}`} data-testid="cosign-row">
      <ShieldCheck size={16} className="cosign-card__icon" aria-hidden />
      <span className="pqs__txt">
        <b>Co-signer approval{sum?.registry_checked ? ', registry-checked' : ''}{cs.signature_valid ? ' ✓' : ''}</b>{' '}
        {sum ? sum.headline : 'A separate co-sign key signed an approval over this payment intent before the transaction was prepared.'}
        {cs.ledger ? <> Ledger seq {cs.ledger.seq}{cs.root ? <>, inside signed history root {cs.root.n}</> : null}.</> : null}
        {sum ? (
          <ul className="mt-2 grid gap-1" data-testid="cosign-checks">
            {sum.checks.map((c) => (
              <li key={c.id} className="flex items-start gap-2 text-[14px]">
                <Check size={14} className={c.ok ? 'cosign-check mt-1 shrink-0 text-po-ok' : 'cosign-check mt-1 shrink-0 text-po-bad'} aria-hidden />
                <span>{c.label}{c.detail ? <span className="text-po-grey"> · {c.detail}</span> : null}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {cs.verify_cli ? <code className="pqs__cmd">{cs.verify_cli}</code> : null}{' '}
        <Link className="pqs__btn" to="/app/proof/history">History</Link>
      </span>
    </div>
  )
}
