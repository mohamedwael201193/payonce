// "Try to break it": take the published release of lock 1 (a real, finalized CPQR-1.1 testnet release), tamper with it,
// and ask POST /api/cpqr/verify what the vault's hash-based check says. Nothing is signed or sent on chain.
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ShieldAlert } from 'lucide-react'
import { TourReceipt } from '../try/TourReceipt'
import { applyTamper, explainVerify, fetchReferenceRelease, postCpqrVerify, readLockId, type CpqrVerify, type TamperKind } from './cpqr'

const OPTS: { k: TamperKind; label: string }[] = [
  { k: 'none', label: 'Our real release of lock 1' },
  { k: 'sig', label: 'Change one signature byte' },
  { k: 'payee', label: 'Swap the payee' },
  { k: 'bounty', label: 'Point it at the 100 CCD lock' },
  { k: 'custom', label: 'Paste your own' },
]

export function TryBreak({ compact = false }: { compact?: boolean }) {
  const ref = useQuery({ queryKey: ['cpqr-ref-release'], queryFn: fetchReferenceRelease, staleTime: Infinity })
  const [kind, setKind] = useState<TamperKind>('sig')
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<{ v: CpqrVerify; kind: TamperKind } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const base = ref.data ?? ''
  const param = useMemo(() => (kind === 'custom' ? custom.trim().replace(/^0x/, '') : applyTamper(base, kind)), [kind, custom, base])
  useEffect(() => { setRes(null); setErr(null) }, [kind])

  async function run() {
    setBusy(true); setErr(null); setRes(null)
    try {
      if (!/^[0-9a-f]+$/i.test(param)) throw new Error('Paste a hex ReleaseParam (0-9, a-f).')
      const v = await postCpqrVerify(param)
      setRes({ v, kind })
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally { setBusy(false) }
  }
  const ex = res ? explainVerify(res.v, res.kind) : null
  return (
    <div className="vt-try" data-testid="vault-try">
      {!compact ? <p className="vt-scope">Start from the published release of lock 1 (finalized on testnet), change it, and check it against the vault's post-quantum key. This is a read-only check: nothing is signed or sent.</p> : null}
      <div className="vt-opts" role="radiogroup" aria-label="Choose a tampered release">
        {OPTS.map((o) => (
          <button key={o.k} type="button" role="radio" aria-checked={kind === o.k} className={`vt-opt${kind === o.k ? ' is-on' : ''}`} onClick={() => setKind(o.k)} data-testid={`vault-opt-${o.k}`}>{o.label}</button>
        ))}
      </div>
      {kind === 'custom' ? (
        <textarea className="vt-hex" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Paste a hex ReleaseParam" aria-label="Your ReleaseParam in hex" spellCheck={false} />
      ) : (
        <p className="vt-scope" data-testid="vault-param-info">{base ? `ReleaseParam ${param.length / 2} bytes · lock ${readLockId(param)}${param !== base ? ' · tampered' : ''}` : 'Loading the published release…'}</p>
      )}
      <div className="vt-actions">
        <button type="button" className="vt-btn vt-btn--primary" onClick={run} disabled={busy || (!base && kind !== 'custom')} data-testid="vault-verify"><ShieldAlert size={16} aria-hidden /> {busy ? 'Checking…' : 'Check it against the vault'}</button>
      </div>
      {err ? <div className="vt-result" data-tone="warn" role="alert"><b>Could not check right now</b>{err} <button type="button" className="vt-btn vt-btn--ghost" onClick={run}>Try again</button></div> : null}
      {res && ex ? (
        <div className="vt-result" data-tone={ex.tone} role="status" data-testid="vault-result">
          <b>{ex.title}</b>
          <span>{ex.detail}</span>
          <div className="vt-facts">
            <span>Lock {res.v.lock_id} ({res.v.lock_status})</span>
            <span>Leaf {res.v.leaf} ({res.v.leaf_status.replace(/_/g, ' ')})</span>
            <span>Signature {res.v.signature_valid ? 'valid' : 'invalid'}</span>
          </div>
        </div>
      ) : null}
      {compact && res && ex ? (
        <div className="tt-receipts">
          <TourReceipt id={`vault-${res.kind}-${res.v.signature_valid}`} tone={res.v.signature_valid ? 'pq' : 'bad'} stamp={res.v.signature_valid ? 'SIGNATURE VALID' : 'REFUSED'} title="Vault check · hash-based PQ" rows={[
            { k: 'Release', v: OPTS.find((o) => o.k === res.kind)?.label ?? res.kind },
            { k: 'Lock', v: `${res.v.lock_id} (${res.v.lock_status})` },
            { k: 'Leaf', v: `${res.v.leaf} (${res.v.leaf_status.replace(/_/g, ' ')})` },
            { k: 'Signature', v: res.v.signature_valid ? 'valid' : 'invalid', tone: res.v.signature_valid ? 'ok' : 'bad' },
            { k: 'Sent on chain', v: 'nothing', tone: 'ok' },
          ]} />
        </div>
      ) : null}
    </div>
  )
}
