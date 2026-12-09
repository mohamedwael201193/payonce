// History Witness (PVOHR1) verification in the browser: RFC 6962 inclusion, statement, both post-quantum signatures.
import { sha256Bytes, sha256Hex } from '../landing/sha256'
import { canonicalJson } from './pq'

export const HISTORY_PINS = {
  ml_dsa_65: 'f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985',
  slh_dsa_sha2_192s: '89065c0fcb6464e3e5a29a95f0401aed7410b6a62b969a8dcde9adc8c4dfb128',
  anchor_account: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB',
}
export type HCheckpoint = { height: string; block_hash: string; read_from?: string; confirmed_by?: { source: string } | null }
export type HAnchor = { state: string; tx_hash: string | null; data_hex: string; block_hash?: string | null }
export type HRoot = { n: number; network?: string; trigger: string; issued_at: string; tree_size: number; merkle_root: string; prev_root_sha256: string; checkpoint: HCheckpoint; statement: string; statement_sha256: string; anchor: HAnchor | null }
export type HSig = { alg: string; signature_b64: string; public_key_sha256: string }
export type HKey = { alg: string; public_key_b64: string; public_key_sha256: string }
export type HRootFull = HRoot & { signatures: HSig[]; public_keys: { ml_dsa_65: HKey; slh_dsa_sha2_192s: HKey } | null }
export type HLedgerRow = { seq: number; prev: string; hash: string; entry: Record<string, unknown>; at?: string }
export type HInclusion = { seq: number; leaf_index: number; leaf: { entry_hash: string; leaf_hash: string }; ledger_row: HLedgerRow | null; root: HRoot; proof: { tree_size: number; path: string[] } }

const fromHex = (h: string) => Uint8Array.from((h.match(/../g) ?? []).map((x) => parseInt(x, 16)))
const toHex = (u: Uint8Array) => Array.from(u, (x) => x.toString(16).padStart(2, '0')).join('')
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length } return o }
export const leafHash = (entryHashHex: string) => toHex(sha256Bytes(cat(new Uint8Array([0]), fromHex(entryHashHex))))
const node = (l: Uint8Array, r: Uint8Array): Uint8Array => sha256Bytes(cat(new Uint8Array([1]), l, r))
export const entryHash = (row: HLedgerRow) => sha256Hex(`PVOPL1|${row.seq}|${row.prev}|${canonicalJson(row.entry)}`)

/** RFC 9162 2.1.3.2 */
export function verifyInclusion(leafHex: string, index: number, size: number, path: string[], rootHex: string): boolean {
  if (!(index >= 0 && index < size)) return false
  let fn = index; let sn = size - 1; let r: Uint8Array = fromHex(leafHex)
  for (const p of path) {
    if (sn === 0) return false
    if ((fn & 1) === 1 || fn === sn) {
      r = node(fromHex(p), r)
      if ((fn & 1) === 0) { while (!((fn & 1) === 1 || fn === 0)) { fn = Math.floor(fn / 2); sn = Math.floor(sn / 2) } }
    } else r = node(r, fromHex(p))
    fn = Math.floor(fn / 2); sn = Math.floor(sn / 2)
  }
  return sn === 0 && toHex(r) === rootHex.toLowerCase()
}

export const statementOf = (r: HRoot) => ['PVOHR1', r.network ?? 'testnet', r.n, r.tree_size, r.merkle_root, r.prev_root_sha256, r.checkpoint.height, r.checkpoint.block_hash, r.issued_at].join('|')

export function anchorHex(r: HRoot, statementSha: string) {
  const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b }
  const u64 = (n: number) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n)); return b }
  return toHex(cat(new TextEncoder().encode('PVOHR1'), u32(r.n), u64(r.tree_size), fromHex(r.merkle_root), fromHex(statementSha)))
}

export async function verifySigs(statement: string, full: HRootFull) {
  const msg = new TextEncoder().encode(statement)
  const ml = full.signatures.find((s) => s.alg === 'ML-DSA-65'); const slh = full.signatures.find((s) => s.alg === 'SLH-DSA-SHA2-192s')
  const k = full.public_keys
  if (!k || !ml || !slh) return { ml: false, slh: false, pinMl: false, pinSlh: false }
  const [{ ml_dsa65 }, { slh_dsa_sha2_192s }] = await Promise.all([import('@noble/post-quantum/ml-dsa.js'), import('@noble/post-quantum/slh-dsa.js')])
  const safe = (f: () => boolean) => { try { return f() } catch { return false } }
  return {
    ml: safe(() => ml_dsa65.verify(b64(ml.signature_b64), msg, b64(k.ml_dsa_65.public_key_b64))),
    slh: safe(() => slh_dsa_sha2_192s.verify(b64(slh.signature_b64), msg, b64(k.slh_dsa_sha2_192s.public_key_b64))),
    pinMl: toHex(sha256Bytes(b64(k.ml_dsa_65.public_key_b64))) === HISTORY_PINS.ml_dsa_65,
    pinSlh: toHex(sha256Bytes(b64(k.slh_dsa_sha2_192s.public_key_b64))) === HISTORY_PINS.slh_dsa_sha2_192s,
  }
}

export async function indexerBlock(hash: string): Promise<{ blockHeight: number; finalized: boolean } | null> {
  try {
    const r = await fetch('https://api-ccdscan.testnet.concordium.com/api/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: `{ blockByBlockHash(blockHash:"${hash}"){ blockHeight finalized } }` }) })
    return (await r.json())?.data?.blockByBlockHash ?? null
  } catch { return null }
}
export async function anchorStatus(tx: string): Promise<{ status?: string; outcome?: string; registeredData?: string; sender?: string } | null> {
  try { const r = await fetch(`https://wallet-proxy.testnet.concordium.com/v0/submissionStatus/${tx}`); return r.ok ? r.json() : null } catch { return null }
}
