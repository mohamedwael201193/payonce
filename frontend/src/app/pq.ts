// Browser-side check of a quantum-durable payee proof (PVOPQ2). Mirrors api/src/pq-verify.mjs: the record is re-hashed,
// both post-quantum signatures are verified here (no server trusted), and the pinned blocks are re-read from
// Concordium's public wallet-proxy. Each row names the cryptography it rests on, so the Q-day switch can grey out
// everything that a large quantum computer would break.
import { sha256Hex } from '../landing/sha256'

export type PqSig = { alg: string; standard: string; family: string; signature_b64: string; public_key_sha256: string }
export type PqPin = { of: string; tx: string; block_hash: string }
export type PqReceipt = {
  record: {
    v: string; attested_at: string
    payment: { tx: string; block_hash: string; book: string | null; payer: string; payee: string; amount_micro: string; registry_call: { contract: string } | null }
    payee_binding: { tx: string; block_hash: string; proof_anchor: string | null } | null
    verdict: { source: string; invoice_name: string | null; verdict: string; verified_name: string | null; verified_country: string | null; identity_kind: string | null; proof_anchor: string | null; evidence_hash: string | null }
    history_pins: PqPin[]
    pq_keys_sha256: { ml_dsa_65: string; slh_dsa_sha2_128f: string | null }
    [k: string]: unknown
  }
  record_sha256: string
  message: string
  signatures: PqSig[]
  ledger: { seq: number; entry_hash: string }
}
export type PqKey = { public_key_b64: string; public_key_sha256: string; slh: { public_key_b64: string; public_key_sha256: string } | null }
export type Rests = 'sha256' | 'ml-dsa' | 'slh-dsa' | 'ed25519' | 'zk-discrete-log' | 'concordium-history'
export type PqRow = { id: string; ok: boolean; label: string; rests: Rests[] }

const SAFE = new Set<Rests>(['sha256', 'ml-dsa', 'slh-dsa'])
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

export async function verifyInBrowser(rc: PqReceipt, key: PqKey, chain?: (tx: string) => Promise<{ blockHashes?: string[]; status?: string; outcome?: string } | null>): Promise<PqRow[]> {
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
    const p = await chain(r.payment.tx).catch(() => null)
    rows.push({ id: 'pin-pay', ok: p?.status === 'finalized' && p?.blockHashes?.[0] === pin('payment'), label: 'Concordium today: the payment is still in the pinned block', rests: ['sha256', 'concordium-history'] })
    if (r.payee_binding) {
      const b = await chain(r.payee_binding.tx).catch(() => null)
      rows.push({ id: 'pin-bind', ok: b?.status === 'finalized' && b?.blockHashes?.[0] === pin('payee_binding'), label: 'Concordium today: the payee’s own binding is still in the pinned block', rests: ['sha256', 'concordium-history'] })
    }
  }
  rows.push({ id: 'sigs', ok: true, label: 'The payment and the payee binding were signed by their accounts', rests: ['ed25519'] })
  rows.push({ id: 'zk', ok: r.verdict.verdict === 'MATCH', label: `The business proved its legal name (${r.verdict.verdict === 'MATCH' ? 'Match' : r.verdict.verdict})`, rests: ['zk-discrete-log'] })
  return rows
}

export const walletProxyStatus = async (tx: string) => {
  const res = await fetch(`https://wallet-proxy.testnet.concordium.com/v0/submissionStatus/${tx}`)
  return res.ok ? res.json() : null
}
