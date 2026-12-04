// Figure 3: send tampered copies of the real release (tx a8a08d8b…) to POST /api/cpqr/verify and read
// the live answer. The verifier recomputes the CPQR-1 digest from the on-chain key and lock: pure hashing,
// nothing signed, nothing sent to the chain.
import { useState } from 'react'
import { ATTACKS, EXPLORER_TX, OWNER_BYTES, RELEASE } from '../../docs/data'
import { getJson } from './api'
import { hex, unhex } from './sha256'
import './pq.css'

type Answer = { ok: boolean; signature_valid: boolean; leaf: number; lock_id: string; payee: string; leaf_status: 'spent' | 'next_unused' | 'out_of_order'; lock_status: string; would_release: string | false; digest: string }
type Region = 'lock' | 'seller' | 'payee' | 'leaf' | 'sig' | 'path'
const LAYOUT: Array<{ id: Region; label: string; from: number; to: number }> = [
  { id: 'lock', label: 'lock', from: 0, to: 8 },
  { id: 'seller', label: 'seller', from: 8, to: 40 },
  { id: 'payee', label: 'payee', from: 40, to: 72 },
  { id: 'leaf', label: 'key #', from: 72, to: 76 },
  { id: 'sig', label: 'WOTS+ signature · 67 × 32 B', from: 76, to: 2228 },
  { id: 'path', label: 'path', from: 2228, to: 2548 },
]
const setU32 = (b: Uint8Array, off: number, v: number) => new DataView(b.buffer).setUint32(off, v, true)
const setLock = (b: Uint8Array, v: number) => new DataView(b.buffer).setBigUint64(0, BigInt(v), true)

type Attack = { id: string; title: string; how: string; regions: Region[]; mutate: (b: Uint8Array) => void; onchain?: string }
const tx = (kind: string) => ATTACKS.find((a) => a.kind === kind)
const ATTACK_LIST: Attack[] = [
  { id: 'replay', title: 'Replay the real release', how: 'Send the exact bytes of the release that already paid devmo.', regions: [], mutate: () => {}, onchain: 'replay_exact' },
  { id: 'relock', title: 'Aim it at the 100 CCD lock', how: 'Same signature, lock 0 → lock 1 (the challenge lock).', regions: ['lock'], mutate: (b) => setLock(b, 1), onchain: 'replay_leaf' },
  { id: 'nextkey', title: 'Claim the next one-time key', how: 'Lock 1, key #1 → #2: the old signature under the next unused key.', regions: ['lock', 'leaf'], mutate: (b) => { setLock(b, 1); setU32(b, 72, 2) }, onchain: 'forged_sig' },
  { id: 'payee', title: 'Swap the payee', how: 'Lock 1, key #2, payee devmo → another account.', regions: ['lock', 'leaf', 'payee'], mutate: (b) => { setLock(b, 1); setU32(b, 72, 2); b.set(unhex(OWNER_BYTES), 40) }, onchain: 'payee_swap' },
  { id: 'sigbyte', title: 'Edit one signature byte', how: 'Lock 1, key #2, and one bit of chain 0 flipped.', regions: ['lock', 'leaf', 'sig'], mutate: (b) => { setLock(b, 1); setU32(b, 72, 2); b[80] ^= 1 }, onchain: 'forged_sig' },
  { id: 'path', title: 'Forge the Merkle path', how: 'Lock 1, key #2, one bit of the first path hash flipped.', regions: ['lock', 'leaf', 'path'], mutate: (b) => { setLock(b, 1); setU32(b, 72, 2); b[2232] ^= 1 } },
  { id: 'skip', title: 'Skip ahead to key #7', how: 'Lock 1, key #7: out of order.', regions: ['lock', 'leaf'], mutate: (b) => { setLock(b, 1); setU32(b, 72, 7) }, onchain: 'wrong_leaf' },
]

/** The first rule, in the contract's order (CPQR-1 §5.3), that this answer fails. */
function contractAnswer(a: Answer): { code: number; name: string; why: string } | null {
  if (a.lock_status !== 'Open') return { code: -8, name: 'LockNotOpen', why: `lock ${a.lock_id} is ${a.lock_status}` }
  if (a.leaf_status === 'spent') return { code: -9, name: 'LeafUsed', why: `one-time key #${a.leaf} is already spent` }
  if (a.leaf_status === 'out_of_order') return { code: -10, name: 'LeafOutOfOrder', why: `key #${a.leaf} is not the next unused key` }
  if (!a.signature_valid) return { code: -13, name: 'BadSignature', why: 'the WOTS+ chains and Merkle path do not reach the registered root' }
  return null
}

export function AttackPlayground() {
  const [sel, setSel] = useState<Attack | null>(null)
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [ans, setAns] = useState<Answer | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [sentHex, setSentHex] = useState('')

  async function send(a: Attack | null, paramHex?: string) {
    setSel(a); setBusy(true); setErr(null); setAns(null)
    let p = paramHex ?? ''
    if (a) { const b = unhex(RELEASE.paramHex); a.mutate(b); p = hex(b) }
    setSentHex(p)
    try {
      setAns(await getJson<Answer>('/api/cpqr/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ param_hex: p }) }))
    } catch (e) {
      setErr(e instanceof Error ? (e.name === 'AbortError' ? 'The verifier did not answer in 25 s (the API may be waking up). Send again.' : e.message) : String(e))
    } finally { setBusy(false) }
  }
  const verdict = ans ? contractAnswer(ans) : null
  const rec = sel?.onchain ? tx(sel.onchain) : undefined

  return (
    <div className="pq">
      <div className="pq-head">
        <h4 className="pq-title">Attack playground: tamper with a real release</h4>
        <span className="pq-tag live">POST /api/cpqr/verify</span>
      </div>
      <p className="pq-note" style={{ marginTop: 0 }}>
        Every attack starts from the bytes of the real release <a className="pq-a" href={`${EXPLORER_TX}${RELEASE.tx}`} target="_blank" rel="noreferrer">{RELEASE.tx.slice(0, 8)}…</a> (2,548 bytes). The verifier reads the key and lock from the chain and recomputes everything.
      </p>
      <div className="pq-attacks" role="group" aria-label="Attacks">
        {ATTACK_LIST.map((a) => (
          <button key={a.id} type="button" className="pq-attack" aria-pressed={sel?.id === a.id} disabled={busy} onClick={() => send(a)}>
            <b>{a.title}</b><span>{a.how}</span>
          </button>
        ))}
      </div>
      <div className="pq-bytes" aria-hidden="true">
        {LAYOUT.map((r) => (
          <div key={r.id} className={sel?.regions.includes(r.id) ? 'hit' : ''} style={{ flex: `${Math.max(r.to - r.from, 60)} 1 0` }} title={`bytes ${r.from}–${r.to - 1}`}>{r.label}</div>
        ))}
      </div>
      <div aria-live="polite">
        {busy && <p className="pq-note">Sending {sentHex.length / 2} bytes to the verifier…</p>}
        {err && <p className="pq-note pq-bad">{err}</p>}
        {ans && (
          <>
            <ul className="pq-checks">
              <li><span>Lock {ans.lock_id}</span><span className={`pq-pill ${ans.lock_status === 'Open' ? 'ok' : 'bad'}`}>{ans.lock_status}</span></li>
              <li><span>One-time key #{ans.leaf}</span><span className={`pq-pill ${ans.leaf_status === 'next_unused' ? 'ok' : 'bad'}`}>{ans.leaf_status.replace(/_/g, ' ')}</span></li>
              <li><span>WOTS+ signature → Merkle root</span><span className={`pq-pill ${ans.signature_valid ? 'ok' : 'bad'}`}>{ans.signature_valid ? 'valid' : 'invalid'}</span></li>
              <li><span>Digest the verifier computed</span><span className="pq-mono">{ans.digest.slice(0, 20)}…</span></li>
            </ul>
            <div className="pq-verdict">
              {verdict
                ? <span className="pq-stamp bad" key={sel?.id ?? 'c'}>refused {verdict.code} {verdict.name}</span>
                : <span className="pq-stamp ok">signature valid; {ans.would_release || 'would not release'}</span>}
              {verdict && <span className="pq-note" style={{ margin: 0 }}>First contract rule that fails: {verdict.why}.</span>}
            </div>
            {rec && <p className="pq-note">The same attack, sent on chain: <a className="pq-a" href={`${EXPLORER_TX}${rec.tx}`} target="_blank" rel="noreferrer">{rec.tx.slice(0, 10)}…</a>, refused {rec.expected_code} {rec.expected}.</p>}
          </>
        )}
      </div>
      <details style={{ marginTop: 12 }}>
        <summary style={{ cursor: 'pointer', fontSize: 13.5, fontWeight: 600 }}>Send your own ReleaseParam</summary>
        <label className="sr-only" htmlFor="pq-custom">ReleaseParam hex</label>
        <textarea id="pq-custom" className="pq-textarea" placeholder="hex ReleaseParam (lock_id u64 LE ‖ seller ‖ payee ‖ leaf u32 LE ‖ Vec sig ‖ Vec path)" value={custom} onChange={(e) => setCustom(e.target.value.trim())} />
        <div className="pq-row" style={{ marginTop: 8 }}>
          <button type="button" className="pq-btn" disabled={busy || !custom} onClick={() => send(null, custom)}>Verify</button>
          <button type="button" className="pq-btn ghost" onClick={() => setCustom(RELEASE.paramHex)}>Load the real release</button>
        </div>
      </details>
    </div>
  )
}
