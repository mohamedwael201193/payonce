// Spend-mandate caps: the buyer account's signed, anchored spend mandate (GET /api/mandate), read live.
// Per-purchase cap, total budget, spent and remaining, with the anchor transaction.
import { useQuery } from '@tanstack/react-query'
import { API_BASE } from '../lib/api'
import './shell-pages.css'

export interface MandateDoc {
  hash: string
  account: string
  agent_token: number | null
  per_purchase_micro: string
  total_micro: string
  expires_at: string
  expired: boolean
  current: boolean
  anchor?: { state?: string; tx_hash?: string; explorer_url?: string } | null
  spent_micro?: string
  remaining_micro?: string
}

export function useMandate() {
  return useQuery({
    queryKey: ['mandate-current'],
    queryFn: async () => {
      const r = await fetch(`${API_BASE}/api/mandate`, { headers: { accept: 'application/json' } })
      if (!r.ok) throw new Error(String(r.status))
      return (await r.json()) as MandateDoc
    },
    staleTime: 300_000,
    retry: 1,
  })
}

export function ccd(micro?: string | null): string {
  if (micro == null) return '—'
  const n = Number(micro) / 1_000_000
  if (!Number.isFinite(n)) return '—'
  return `${n.toLocaleString('en-US', { maximumFractionDigits: 6 })} CCD`
}

/** True when this payment was made under the buyer-agent spend mandate (same payer and amount within the cap). */
export function mandateGovernsPayment(m: MandateDoc, receipt: { payer?: string | null; amount_display?: string }): boolean {
  if (!receipt.payer || m.account !== receipt.payer) return false
  // The mandate caps CCD purchases: a payment in another asset was not made under it.
  const asset = (m as { asset?: string }).asset ?? 'CCD'
  if (/EUDemo/i.test(receipt.amount_display ?? '') && !/EUDemo/i.test(asset)) return false
  if (!/EUDemo/i.test(receipt.amount_display ?? '') && /EUDemo/i.test(asset)) return false
  const num = receipt.amount_display?.replace(/,/g, '').match(/([0-9]*\.?[0-9]+)/)
  const paid = num ? Math.round(Number(num[1]) * 1_000_000) : null
  const cap = Number(m.per_purchase_micro)
  if (paid != null && Number.isFinite(cap) && paid > cap) return false
  return true
}


/** The one formula: remaining = total budget - spent (micro CCD), the same on every page. */
export function remainingMicro(m: Pick<MandateDoc, 'total_micro' | 'spent_micro' | 'remaining_micro'>): string | null {
  try { return (BigInt(m.total_micro) - BigInt(m.spent_micro ?? '0')).toString() } catch { return m.remaining_micro ?? null }
}

export const MANDATE_CAP_LABEL = 'Mandate cap: signer and sponsor policy'

/** Per-purchase cap, total budget, spent and remaining. Shared by the overview card and /accountability. */
export function MandateFigures({ m }: { m: MandateDoc }) {
  return (
    <dl className="mnd" data-testid="mandate-figures">
      <div><dt>Per-purchase cap</dt><dd>{ccd(m.per_purchase_micro)}</dd></div>
      <div><dt>Total budget</dt><dd>{ccd(m.total_micro)}</dd></div>
      <div><dt>Spent under it, all payments so far</dt><dd>{ccd(m.spent_micro)}</dd></div>
      <div><dt>Remaining (budget − spent)</dt><dd>{ccd(remainingMicro(m))}</dd></div>
    </dl>
  )
}

const day = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : `${d.getUTCDate()} ${d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${d.getUTCFullYear()}`
}

export function MandateCaps({ compact = false, receipt }: { compact?: boolean; receipt?: { payer?: string | null; amount_display?: string } }) {
  const q = useMandate()
  const m = q.data
  if (receipt) {
    if (q.isLoading || q.isError) return null
    if (!m || !mandateGovernsPayment(m, receipt)) return null
  }
  return (
    <section className={`sx-card mnd-card${compact ? ' is-compact' : ''}`} aria-labelledby="mnd-h" data-testid="mandate-caps">
      <div className="sx-card__head">
        <h2 id="mnd-h">Spend mandate</h2>
        <span className="sx-muted">{MANDATE_CAP_LABEL} · signed by the buyer account, anchored on chain</span>
      </div>
      {q.isError ? <p className="sx-muted">The mandate could not be read right now. The cap is a signer and sponsor policy.</p> : !m ? <p className="sx-muted">Loading the mandate…</p> : (
        <>
          <MandateFigures m={m} />
          <p className="sx-muted mnd-foot">
            {m.expired ? 'Expired' : 'Valid'} until {day(m.expires_at)}
            {m.anchor?.tx_hash ? <> · <a className="sx-link" href={m.anchor.explorer_url ?? `https://ccdexplorer.io/testnet/transaction/${m.anchor.tx_hash}`} target="_blank" rel="noreferrer">anchor tx {m.anchor.tx_hash.slice(0, 8)}…</a></> : null}
            {' '}· mandate <code>{m.hash.slice(0, 10)}…</code>. The buyer agent and the fee sponsor refuse anything above the cap or the remaining budget before it signs.
          </p>
        </>
      )}
    </section>
  )
}
