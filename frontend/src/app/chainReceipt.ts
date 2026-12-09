// PCR1 in the browser: the same receipt api/src/chain-receipt.mjs and `payonce-pq-verify demo` derive, rebuilt here
// from the Concordium wallet-proxy's public view of the payment. No PayOnce endpoint is read.
export const WALLET_PROXY = 'https://wallet-proxy.testnet.concordium.com'
export const ANCHOR_ACCOUNT = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB'
export const PUBLISHED_RECEIPTS = 'https://raw.githubusercontent.com/mohamedwael201193/payonce/main/verify/chain-receipts.json'

type Addr = { index?: number | string; subindex?: number | string } | string | null | undefined
type TraceEv = { type?: string; address?: Addr; from?: Addr; to?: Addr; amount?: string | number; receiveName?: string; instigator?: { type?: string; address?: Addr } }
export type WalletProxyStatus = {
  status?: string; outcome?: string; blockHashes?: string[]; sender?: string; to?: string; amount?: string | number
  sponsor?: { sponsor?: string; cost?: string } | null; trace?: TraceEv[]; transactionHash?: string; registeredData?: string
}
export type ChainReceipt = {
  v: 'PCR1'; network: 'testnet'; tx: string; block_hash: string; sender: string; sponsor: string | null; kind: 'transfer' | 'contract'
  contract: string | null; entrypoint: string | null; amount_micro: string; payouts: { to: string; amount_micro: string }[]; held_micro: string
}

export function canonicalJson(v: unknown): string {
  const norm = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(norm)
    if (x && typeof x === 'object') return Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, norm((x as Record<string, unknown>)[k])]))
    return x
  }
  return JSON.stringify(norm(v))
}
export async function sha256HexOf(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('')
}
export const receiptHash = (r: ChainReceipt) => sha256HexOf(canonicalJson(r))

const addrStr = (a: Addr) => (a && typeof a === 'object' && a.index != null ? `<${a.index},${a.subindex ?? 0}>` : null)
const acct = (a: Addr) => (typeof a === 'string' ? a : a && typeof a === 'object' && typeof (a as { address?: unknown }).address === 'string' ? ((a as { address: string }).address) : null)

function finish(b: { tx: string; block_hash: string; sender: string; sponsor: string | null; kind: 'transfer' | 'contract'; contract?: string | null; entrypoint?: string | null; amount: string | number; payouts: { to: string | null; amount_micro: string | number | undefined }[] }): ChainReceipt {
  const big = (x: unknown) => BigInt(String(x ?? '0'))
  const paid = b.payouts.reduce((s, p) => s + big(p.amount_micro), 0n)
  return {
    v: 'PCR1', network: 'testnet', tx: b.tx.toLowerCase(), block_hash: b.block_hash.toLowerCase(), sender: b.sender, sponsor: b.sponsor ?? null,
    kind: b.kind, contract: b.contract ?? null, entrypoint: b.entrypoint ?? null, amount_micro: String(big(b.amount)),
    payouts: b.payouts.map((p) => ({ to: p.to ?? '', amount_micro: String(big(p.amount_micro)) })), held_micro: String(b.kind === 'contract' ? big(b.amount) - paid : 0n),
  }
}

export function fromWalletProxy(ws: WalletProxyStatus | null | undefined, txHash: string): ChainReceipt | null {
  if (!ws || ws.status !== 'finalized' || ws.outcome !== 'success') return null
  const block = ws.blockHashes?.[0]
  if (!block || !ws.sender) return null
  const base = { tx: txHash, block_hash: block, sender: ws.sender, sponsor: ws.sponsor?.sponsor ?? null }
  const trace = Array.isArray(ws.trace) ? ws.trace : null
  if (!trace && typeof ws.to === 'string' && ws.amount != null) return finish({ ...base, kind: 'transfer', amount: ws.amount, payouts: [{ to: ws.to, amount_micro: ws.amount }] })
  if (!trace) return null
  const top = trace.find((e) => e.type === 'updated' && e.instigator?.type === 'AddressAccount' && acct(e.instigator.address) === ws.sender)
  if (!top) return null
  const c = addrStr(top.address)
  const payouts = trace.filter((e) => e.type === 'transferred' && addrStr(e.from) === c).map((e) => ({ to: acct(e.to), amount_micro: e.amount }))
  return finish({ ...base, kind: 'contract', contract: c, entrypoint: top.receiveName ?? null, amount: top.amount ?? '0', payouts })
}

export type Pcr1 = { receipt_hash: string; payment_tx: string; prev_anchor_tx: string | null }
export function decodePcr1(hex: string | null | undefined): Pcr1 | null {
  const h = String(hex ?? '').toLowerCase()
  if (h.length !== 200 || h.slice(0, 8) !== '50435231') return null
  const prev = h.slice(136, 200)
  return { receipt_hash: h.slice(8, 72), payment_tx: h.slice(72, 136), prev_anchor_tx: /^0+$/.test(prev) ? null : prev }
}

export async function walletProxyStatus(tx: string): Promise<WalletProxyStatus> {
  const r = await fetch(`${WALLET_PROXY}/v0/submissionStatus/${tx}`)
  if (!r.ok) throw new Error(`wallet-proxy HTTP ${r.status}`)
  return (await r.json()) as WalletProxyStatus
}

/** Find the PCR1 anchor of a payment without PayOnce: a given anchor tx, else the published list on GitHub, else the
    anchor account's newest registered data on the wallet-proxy. */
export async function findAnchor(tx: string, hint?: string | null): Promise<{ anchor_tx: string; how: string } | null> {
  if (hint && /^[0-9a-f]{64}$/.test(hint)) return { anchor_tx: hint, how: 'anchor given in the link' }
  try {
    const r = await fetch(PUBLISHED_RECEIPTS)
    if (r.ok) { const j = (await r.json()) as { receipts?: { payment_tx: string; anchor_tx: string }[] }; const m = j.receipts?.find((x) => x.payment_tx === tx); if (m) return { anchor_tx: m.anchor_tx, how: 'published list in the public repository' } }
  } catch { /* fall through */ }
  try {
    const r = await fetch(`${WALLET_PROXY}/v1/accTransactions/${ANCHOR_ACCOUNT}?limit=1000&order=descending`)
    if (r.ok) {
      const j = (await r.json()) as { transactions?: { transactionHash: string; details?: { registeredData?: string } }[] }
      const m = j.transactions?.find((t) => decodePcr1(t.details?.registeredData)?.payment_tx === tx)
      if (m) return { anchor_tx: m.transactionHash, how: 'searched the anchor account on the wallet-proxy' }
    }
  } catch { /* none */ }
  return null
}
