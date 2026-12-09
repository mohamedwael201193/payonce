// Browser-side check of a post-quantum signed payee record (PVOPQ2). Mirrors api/src/pq-verify.mjs and
// payonce-pq-verify@0.5.1: the record is re-hashed, both post-quantum signatures are verified here
// (no server trusted), CIS-2 / EUDemo transfers parse the same way as pay_ccd, and a well-formed
// recorded verdict holds (MATCH still needs a verified name). Each row names the cryptography it
// rests on, so the Q-day switch can grey out everything that a large quantum computer would break.
import { sha256Hex } from '../landing/sha256'

export type PqSig = { alg: string; standard: string; family: string; signature_b64: string; public_key_sha256: string }
export type PqPin = { of: string; tx: string; block_hash: string }
export type PqVerdict = {
  source: string
  invoice_name: string | null
  name_source?: string | null
  verdict: string
  verified_name: string | null
  verified_country: string | null
  identity_kind: string | null
  proof_anchor: string | null
  evidence_hash: string | null
}
export type PqPayment = {
  tx: string
  block_hash: string
  book: string | null
  payer: string
  payee: string
  amount_micro: string
  token_id?: string | null
  payable_id?: string | null
  seller?: string | null
  entrypoint?: string | null
  registry_call: { contract: string } | null
}
export type PqReceipt = {
  record: {
    v: string; attested_at: string
    payment: PqPayment
    payee_binding: { tx: string; block_hash: string; proof_anchor: string | null } | null
    verdict: PqVerdict
    history_pins: PqPin[]
    pq_keys_sha256: { ml_dsa_65: string; slh_dsa_sha2_128f: string | null }
    [k: string]: unknown
  }
  record_sha256: string
  message: string
  signatures: PqSig[]
  ledger: { seq: number; entry_hash: string }
  supersedes?: string
  supersedes_seq?: number
  prior_url?: string
  superseded_by?: string
  superseded_by_seq?: number
  superseded_at?: string
  priors?: Array<{ at?: string; seq: number; url: string; record_sha256: string; superseded_by?: string }>
}
export type PqKey = { public_key_b64: string; public_key_sha256: string; slh: { public_key_b64: string; public_key_sha256: string } | null }
export type Rests = 'sha256' | 'ml-dsa' | 'slh-dsa' | 'ed25519' | 'zk-discrete-log' | 'concordium-history'
export type PqRow = { id: string; ok: boolean; label: string; rests: Rests[] }
export type WalletStatus = {
  blockHashes?: string[]
  status?: string
  outcome?: string
  sender?: string
  to?: string
  tokenId?: string
  tokenAmount?: { decimals?: number; value?: string } | string | null
  memo?: string
  transactionHash?: string
  trace?: Array<Record<string, unknown>>
  [k: string]: unknown
}

export const BOOKS = ['<13172,0>', '<13173,0>']
const SAFE = new Set<Rests>(['sha256', 'ml-dsa', 'slh-dsa'])
const VOP_VERDICTS = new Set(['MATCH', 'CLOSE_MATCH', 'NO_MATCH', 'UNVERIFIED'])
export const survives = (r: PqRow) => r.rests.every((x) => SAFE.has(x))

export function canonicalJson(v: unknown): string {
  const norm = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(norm)
    if (x && typeof x === 'object') return Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, norm((x as Record<string, unknown>)[k])]))
    return x
  }
  return JSON.stringify(norm(v))
}
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const hex = (u: Uint8Array) => Array.from(u, (x) => x.toString(16).padStart(2, '0')).join('')
async function sha256B64(s: string) {
  const d = await crypto.subtle.digest('SHA-256', b64(s))
  return hex(new Uint8Array(d))
}

const bookStr = (a: unknown) => {
  if (!a || typeof a !== 'object') return null
  const rec = a as { index?: number; subindex?: number }
  return rec.index != null ? `<${rec.index},${rec.subindex ?? 0}>` : null
}

/** Decode a wallet-proxy memo (hex of UTF-8, or already plain) that names a PayOnce payable. */
export function memoText(memo: unknown): string {
  if (typeof memo !== 'string' || !memo) return ''
  if (/payable:/.test(memo)) return memo
  if (/^[0-9a-fA-F]+$/.test(memo) && memo.length % 2 === 0) {
    try {
      const bytes = new Uint8Array(memo.length / 2)
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(memo.slice(i * 2, i * 2 + 2), 16)
      const s = new TextDecoder().decode(bytes)
      if (/payable:/.test(s)) return s
    } catch { /* not UTF-8 hex */ }
  }
  return memo
}

/** Parse a wallet-proxy submissionStatus: pay_ccd on a book, or a CIS-2 / EUDemo transfer whose memo names a payable. */
export function parsePayment(ws: WalletStatus | null | undefined, books: string[] = BOOKS) {
  if (!ws || ws.status !== 'finalized' || ws.outcome !== 'success') return null
  const trace = Array.isArray(ws.trace) ? ws.trace : []
  const pay = trace.find((t) => t.type === 'updated' && String(t.receiveName ?? '').endsWith('.pay_ccd') && books.includes(bookStr(t.address) ?? ''))
  if (pay) {
    const book = bookStr(pay.address)
    const tr = trace.find((t) => t.type === 'transferred' && bookStr(t.from) === book && typeof t.to === 'string')
    if (!tr || typeof tr.to !== 'string') return null
    return { tx: (ws.transactionHash as string | undefined) ?? null, block_hash: ws.blockHashes?.[0] ?? null, book, payer: ws.sender ?? null, payee: tr.to, amount_micro: String(tr.amount), token_id: null as string | null }
  }
  const token = String(ws.tokenId ?? '').trim()
  if (!token || typeof ws.to !== 'string') return null
  const named = String(memoText(ws.memo)).match(/payable:([1-9A-HJ-NP-Za-km-z]{50,60}):(\d+)/)
  if (!named) return null
  const amt = ws.tokenAmount
  const amount_micro = amt && typeof amt === 'object' && amt.value != null ? String(amt.value) : (amt == null ? '' : String(amt))
  if (!amount_micro) return null
  return {
    tx: (ws.transactionHash as string | undefined) ?? null, block_hash: ws.blockHashes?.[0] ?? null, book: null as string | null,
    payer: ws.sender ?? null, payee: ws.to, amount_micro, token_id: token, payable_id: named[2], seller: named[1],
  }
}

/** The recorded VoP verdict is well-formed. MATCH still requires a verified name; UNVERIFIED is an honest recorded outcome. */
export function recordedVerdictHolds(v: PqVerdict | null | undefined) {
  if (!v || !VOP_VERDICTS.has(v.verdict)) return false
  if (v.verdict === 'MATCH') return !!v.verified_name
  return true
}

export function paymentAmountDetail(pay: { token_id?: string | null; amount_micro?: string; payee?: string } | null) {
  if (!pay) return 'not found'
  const unit = pay.token_id ? pay.token_id : 'µCCD'
  return `${pay.amount_micro} ${unit} -> ${String(pay.payee).slice(0, 8)}…`
}

/** Invented fallback names and invoices with no legal-name line are unnamed, not a failed check. */
export function isUnnamedPayee(v?: { verified_name?: string | null; invoice_name?: string | null; name_source?: string | null } | null) {
  if (!v) return true
  if (v.verified_name) return false
  if (v.name_source === 'invoice_has_no_legal_name' || v.name_source === 'invoice_fallback') return true
  if (v.invoice_name && v.invoice_name !== 'invoice payee') return false
  return !v.invoice_name
}

export function verdictRowLabel(v?: PqVerdict | null) {
  if (isUnnamedPayee(v)) return 'payee name: not on invoice'
  if (v?.verdict === 'MATCH' && v.verified_name) return `The business proved its legal name (${v.verified_name})`
  return `Verdict the agent acted on: ${v?.verdict} (${v?.source ?? 'at_attestation'})`
}

export function paymentAmountLabel(p: PqPayment) {
  const micro = Number(p.amount_micro)
  const unit = p.token_id || 'CCD'
  const human = Number.isFinite(micro) ? String(micro / 1e6) : p.amount_micro
  return `${human} ${unit}`
}

export function payeeHeading(v: PqVerdict) {
  if (v.verified_name) return v.verified_name
  if (isUnnamedPayee(v)) return 'payee name: not on invoice'
  return v.invoice_name as string
}

export async function verifyInBrowser(rc: PqReceipt, key: PqKey, chain?: (tx: string) => Promise<WalletStatus | null>): Promise<PqRow[]> {
  const rows: PqRow[] = []
  const r = rc.record
  const recSha = sha256Hex(canonicalJson(r))
  rows.push({ id: 'record', ok: recSha === rc.record_sha256, label: 'The record re-hashes to the signed SHA-256', rests: ['sha256'] })
  const pin = (of: string) => r.history_pins.find((p) => p.of === of)?.block_hash ?? null
  const msg = `PVOPQ2|${recSha}|${rc.ledger.seq}|${pin('payment')}|${pin('payee_binding') ?? '-'}`
  rows.push({ id: 'message', ok: msg === rc.message, label: 'The signed message binds this record, its ledger slot and both block hashes', rests: ['sha256'] })
  const mlKeyOk = (await sha256B64(key.public_key_b64)) === r.pq_keys_sha256.ml_dsa_65
  const slhKeyOk = !!key.slh && (await sha256B64(key.slh.public_key_b64)) === r.pq_keys_sha256.slh_dsa_sha2_128f
  const enc = new TextEncoder().encode(rc.message)
  const { ml_dsa65 } = await import('@noble/post-quantum/ml-dsa.js')
  const { slh_dsa_sha2_128f } = await import('@noble/post-quantum/slh-dsa.js')
  const ml = rc.signatures.find((s) => s.alg === 'ML-DSA-65')
  const slh = rc.signatures.find((s) => s.alg === 'SLH-DSA-SHA2-128f')
  let mlOk = false, slhOk = false
  try { mlOk = !!ml && mlKeyOk && ml_dsa65.verify(b64(ml.signature_b64), enc, b64(key.public_key_b64)) } catch { mlOk = false }
  try { slhOk = !!slh && slhKeyOk && !!key.slh && slh_dsa_sha2_128f.verify(b64(slh.signature_b64), enc, b64(key.slh.public_key_b64)) } catch { slhOk = false }
  rows.push({ id: 'ml', ok: mlOk, label: 'ML-DSA-65 signature (NIST FIPS 204, lattice) verifies in your browser', rests: ['ml-dsa'] })
  rows.push({ id: 'slh', ok: slhOk, label: 'SLH-DSA-SHA2-128f signature (NIST FIPS 205, hash-based) verifies in your browser', rests: ['slh-dsa'] })
  if (chain) {
    const ps = await chain(r.payment.tx).catch(() => null)
    const books = [...BOOKS, r.payment.book].filter((b): b is string => !!b)
    const pay = parsePayment(ps, books)
    rows.push({ id: 'pin-pay', ok: ps?.status === 'finalized' && ps?.blockHashes?.[0] === pin('payment'), label: 'Concordium today: the payment is still in the pinned block', rests: ['sha256', 'concordium-history'] })
    rows.push({
      id: 'pay',
      ok: !!pay && pay.payee === r.payment.payee && pay.amount_micro === r.payment.amount_micro && pay.book === r.payment.book,
      label: `Chain today: same payment, payee and amount (${paymentAmountDetail(pay)})`,
      rests: ['ed25519', 'concordium-history'],
    })
    if (r.payee_binding) {
      const b = await chain(r.payee_binding.tx).catch(() => null)
      rows.push({ id: 'pin-bind', ok: b?.status === 'finalized' && b?.blockHashes?.[0] === pin('payee_binding'), label: 'Concordium today: the payee’s own binding is still in the pinned block', rests: ['sha256', 'concordium-history'] })
    }
  }
  rows.push({ id: 'zk', ok: recordedVerdictHolds(r.verdict), label: verdictRowLabel(r.verdict), rests: ['zk-discrete-log', 'sha256'] })
  return rows
}

export const walletProxyStatus = async (tx: string): Promise<WalletStatus | null> => {
  const res = await fetch(`https://wallet-proxy.testnet.concordium.com/v0/submissionStatus/${tx}`)
  return res.ok ? res.json() : null
}
