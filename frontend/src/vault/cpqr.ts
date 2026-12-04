// CPQR-1 (Concordium PQ Release): live read API types and the tamper helpers for "Break the Vault".
// Scope: the release authorization of a CPQR-1.1 lock is post-quantum signed (hash-based WOTS+/SHA-256, checked on chain).
import { PUBLIC_API_BASE } from '../app/verifier'

export interface CpqrVault {
  live: boolean
  read_at: string
  vault: string
  book: string
  balance_ccd: number
  stats: { locks: number; releases: number; refused_attempts: number; rotations: number }
  pq_key: { root: string; seed: string; height: number; next_leaf: number; one_time_keys_left: number; alg_name?: string }
  locks?: { demo?: CpqrLock; challenge?: CpqrLock }
}
export interface CpqrLock { lock_id: number; amount_micro_ccd: string; status: string; released_to?: string }
export interface CpqrAttempt { tx: string; at: string; lock_id: number; sender: string; code: number; reason: string; kind: string }
export interface CpqrReleased { tx: string; at: string; lock_id: number; payee: string; amount_micro_ccd: string; leaf: number }
export interface CpqrAttempts { vault: string; source: string; refused: CpqrAttempt[]; released: CpqrReleased[] }
export interface CpqrVerify {
  ok: boolean
  leaf: number
  lock_id: string
  seller: string
  payee: string
  digest: string
  signature_valid: boolean
  leaf_status: 'spent' | 'next_unused' | 'out_of_order' | 'reserved' | 'retired_key'
  signed_under?: string | null
  lock_status: string
  would_release: string | false
}

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${PUBLIC_API_BASE}${path}`, { headers: { accept: 'application/json' } })
  if (!r.ok) throw new Error(`${path} ${r.status}`)
  return (await r.json()) as T
}
export const fetchCpqrVault = () => getJson<CpqrVault>('/api/cpqr/vault')
export const fetchCpqrAttempts = () => getJson<CpqrAttempts>('/api/cpqr/attempts')
export async function fetchReferenceRelease(): Promise<string> {
  const r = await fetch('/cpqr-v1-1-release.hex')
  if (!r.ok) throw new Error('reference release ' + r.status)
  return (await r.text()).trim()
}
export async function postCpqrVerify(param_hex: string, lock_id?: number): Promise<CpqrVerify> {
  const r = await fetch(`${PUBLIC_API_BASE}/api/cpqr/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(lock_id == null ? { param_hex } : { param_hex, lock_id }) })
  const body = (await r.json().catch(() => ({}))) as CpqrVerify & { error?: { message?: string } }
  if (!r.ok) throw new Error(body.error?.message ?? `verify ${r.status}`)
  return body
}

// ---- ReleaseParam layout (CPQR-1 spec): lock_id u64 | seller 32 | payee 32 | leaf u32 | n_sig u32 | sig n×32 | n_path u32 | path n×32 ----
export const OFF = { lock: 0, seller: 8, payee: 40, leaf: 72, nsig: 76, sig: 80 }

export function flipHexByte(hex: string, byteOffset: number): string {
  const i = byteOffset * 2
  const b = parseInt(hex.slice(i, i + 2), 16) ^ 0x01
  return hex.slice(0, i) + b.toString(16).padStart(2, '0') + hex.slice(i + 2)
}
/** Aim the published release (lock 1) at the 100 CCD challenge lock (lock 0) by rewriting the lock id field. */
export function setLockId(hex: string, lockId: number): string {
  const b = new ArrayBuffer(8)
  new DataView(b).setBigUint64(0, BigInt(lockId), true)
  const le = [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
  return le + hex.slice(16)
}
export function readLockId(hex: string): number {
  const bytes = hex.slice(0, 16).match(/../g) ?? []
  let v = 0n
  bytes.reverse().forEach((x) => { v = (v << 8n) | BigInt(parseInt(x, 16)) })
  return Number(v)
}

export type TamperKind = 'none' | 'sig' | 'payee' | 'bounty' | 'custom'
export function applyTamper(base: string, kind: TamperKind): string {
  if (kind === 'sig') return flipHexByte(base, OFF.sig + 32) // one bit of the second WOTS+ chain value
  if (kind === 'payee') return flipHexByte(base, OFF.payee + 5) // swap a byte of the payee account
  if (kind === 'bounty') return setLockId(base, 0)
  return base
}

/** Plain-language refusal/acceptance, built only from fields the API returned. */
export function explainVerify(v: CpqrVerify, kind: TamperKind): { tone: 'ok' | 'bad' | 'warn'; title: string; detail: string } {
  if (!v.signature_valid) {
    const why = kind === 'payee'
      ? 'The payee in the request was changed after it was signed, so the signed digest no longer matches.'
      : kind === 'bounty'
        ? 'The signature covers lock 1 and its amount; pointed at the challenge lock 0 it does not match.'
        : 'A byte of the hash-based signature was changed, so it no longer rebuilds the published root.'
    return { tone: 'bad', title: 'Refused: the post-quantum signature does not verify', detail: why }
  }
  if (v.leaf_status === 'retired_key') {
    return { tone: 'warn', title: 'Signature valid, but under a retired key', detail: 'This release was signed under a key the owner has since rotated away. The contract checks only the current key, so it can never release anything again.' }
  }
  if (v.leaf_status === 'spent' || v.lock_status === 'Released') {
    const parts = []
    if (v.leaf_status === 'spent') parts.push(`one-time key leaf ${v.leaf} is already spent`)
    if (v.lock_status === 'Released') parts.push(`lock ${v.lock_id} is already released`)
    return { tone: 'warn', title: 'Signature valid, but the contract still refuses it', detail: `The hash-based signature checks out, yet ${parts.join(' and ')}. A one-time key can release only once, and a lock opens only once.` }
  }
  return { tone: 'ok', title: 'Signature valid for an open lock', detail: 'The hash-based signature verifies against the published root for the next unused one-time key.' }
}
