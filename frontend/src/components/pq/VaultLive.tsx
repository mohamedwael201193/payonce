// Figure 4: the live CPQR-1.1 vault (cpqr_v1_1), read from the node by the API.
import { useEffect, useState } from 'react'
import { EXPLORER_INSTANCE, EXPLORER_TX, RECORDED_VAULT, VAULT, VAULT_CCDSCAN, VAULT_INDEX } from '../../docs/data'
import { getJson, localTime } from './api'
import './pq.css'

type Vault = { live: boolean; read_at: string; balance_ccd: number; stats: { locks: number; releases: number; refused_attempts: number; rotations: number }; pq_key: { height: number; next_leaf: number; one_time_keys_left: number; root: string }; locks?: Record<string, { lock_id: number; amount_micro_ccd: string; status: string }>; stale_since?: string }
type Attempts = { refused: Array<{ tx: string; at: string; code: number; reason: string; lock_id: number | null }>; released: Array<{ tx: string; at: string; amount_micro_ccd: string; leaf: number }> }

function useCount(target: number) {
  const [v, setV] = useState(target)
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setV(target); return }
    const t0 = performance.now(); let id = 0
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / 1100); setV(Math.round(target * (1 - Math.pow(1 - k, 3)))); if (k < 1) id = requestAnimationFrame(tick) }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [target])
  return v
}

export function VaultLive({ compact = false }: { compact?: boolean }) {
  const [vault, setVault] = useState<Vault | null>(null)
  const [att, setAtt] = useState<Attempts | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let dead = false
    const load = () => {
      getJson<Vault>('/api/cpqr/vault').then((v) => { if (!dead) { setVault(v); setFailed(false) } }).catch(() => { if (!dead) setFailed(true) })
      if (!compact) getJson<Attempts>('/api/cpqr/attempts').then((a) => { if (!dead) setAtt(a) }).catch(() => {})
    }
    load()
    const id = setInterval(load, 30000)
    return () => { dead = true; clearInterval(id) }
  }, [compact])
  const v = vault ?? (failed ? (RECORDED_VAULT as unknown as Vault) : null)
  const bal = useCount(v?.balance_ccd ?? 0)
  const live = !!vault?.live
  const challenge = vault?.locks?.challenge

  return (
    <div className="pq">
      <div className="pq-head">
        <h4 className="pq-title">Reference vault <a className="pq-a" href={`${EXPLORER_INSTANCE}${VAULT_INDEX}/0`} target="_blank" rel="noreferrer">{VAULT}</a> <a className="pq-a" href={VAULT_CCDSCAN} target="_blank" rel="noreferrer">(CCDScan)</a> on Concordium testnet</h4>
        <span className={`pq-tag ${v ? (live ? 'live' : 'stale') : ''}`}>
          {!v ? 'reading the node…' : live ? `live · read ${localTime(vault!.read_at)}` : `recorded ${localTime(vault?.stale_since ?? RECORDED_VAULT.read_at)}`}
        </span>
      </div>
      <div className="pq-grid2" aria-busy={!v}>
        <div className="pq-stat"><b>{v ? `${bal.toLocaleString('en')} CCD` : '—'}</b><span>testnet bounty{challenge ? ` · lock ${challenge.lock_id} ${challenge.status}` : ''}</span></div>
        <div className="pq-stat"><b>{v ? v.stats.releases : '—'}</b><span>post-quantum releases</span></div>
        <div className="pq-stat"><b>{v ? v.stats.refused_attempts : '—'}</b><span>refused attempts recorded on chain</span></div>
        <div className="pq-stat"><b>{v ? `#${v.pq_key.next_leaf}` : '—'}</b><span>next one-time key · {v ? v.pq_key.one_time_keys_left.toLocaleString('en') : '—'} left of {v ? (2 ** v.pq_key.height - 1).toLocaleString('en') : '—'} (the last is kept for rotation)</span></div>
      </div>
      {v && <p className="pq-note">Registered PQ root <span className="pq-mono">{v.pq_key.root.slice(0, 24)}…</span> · WOTS+ w=16, SHA-256, height {v.pq_key.height}</p>}
      {!compact && att && (
        <div className="pq-scroll" style={{ marginTop: 10 }}>
          <table className="pq-table">
            <thead><tr><th>When</th><th>Outcome</th><th>Tx</th></tr></thead>
            <tbody>
              {[...att.released.map((r) => ({ at: r.at, tx: r.tx, ok: true, label: `released ${Number(r.amount_micro_ccd) / 1e6} CCD · key #${r.leaf}` })), ...att.refused.map((r) => ({ at: r.at, tx: r.tx, ok: false, label: `refused ${r.code} ${r.reason}${r.lock_id != null ? ` · lock ${r.lock_id}` : ''}` }))]
                .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8).map((r) => (
                  <tr key={r.tx}><td>{localTime(r.at)}</td><td><span className={`pq-pill ${r.ok ? 'ok' : 'bad'}`}>{r.label}</span></td><td><a className="pq-a pq-mono" href={`${EXPLORER_TX}${r.tx}`} target="_blank" rel="noreferrer">{r.tx.slice(0, 8)}…</a></td></tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
