// "Try to break it", no wallet: every attack in the live catalogue (GET /api/proof/attacks). Chain attacks are the
// exact transactions an attacker would send, run by a Concordium node as dry runs (InvokeInstance) on contract v3;
// API, agent and PQ Bridge attacks run the production code. Every answer shown is the real one returned by the API.
import { useQueryClient, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { walletApi } from '../wallet/api'

type Attack = { id: string; layer: string; method: string; title: string; attacker: string; expected: string[]; got: string | null; refused: boolean | null; pass: boolean; plain: string; tx_hash?: string; carried_forward?: boolean; last_verified_at?: string; last_verified_note?: string }
type Card = { generated_at: string; took_ms: number; book: string; module: string | null; total: number; passed: number; distinct_chain_codes: number; attacks: Attack[]; this_run?: { passed: number; total: number }; carried_forward?: string[]; last_verified_at?: string; last_good_note?: string }
export const MODULE_REF = '8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946'
const LAYER: Record<string, string> = { chain: 'Contract (dry run on chain)', api: 'Payee check (API)', agent: 'Agent guard', co_signer: 'Co-signer (registry read)', pq: 'PQ Bridge' }

export function VerifiedModuleBadge() {
  return (
    <a className="bl-verified" href={`https://ccdexplorer.io/testnet/module/${MODULE_REF}`} target="_blank" rel="noreferrer" data-testid="verified-badge">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      CCDExplorer: source verified · module {MODULE_REF.slice(0, 8)}…
    </a>
  )
}

function fmtUtc(iso: string): string {
  const t = new Date(iso)
  if (Number.isNaN(t.getTime())) return ''
  return `${t.getUTCDate()} ${t.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })}, ${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')} UTC`
}

function ago(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (s < 60) return `${s} s ago`
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  return `${Math.round(s / 3600)} h ago`
}

export function BreakItLive() {
  const qc = useQueryClient()
  const [fresh, setFresh] = useState<'idle' | 'busy' | 'error'>('idle')
  const [started, setStarted] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const q = useQuery({ queryKey: ['proof-attacks'], queryFn: () => walletApi<Card>('/api/proof/attacks'), staleTime: 300_000, retry: 1 })
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), fresh === 'busy' ? 200 : 15_000)
    return () => window.clearInterval(t)
  }, [fresh])
  async function rerun() {
    setFresh('busy')
    setStarted(Date.now())
    try { const v = await walletApi<Card>('/api/proof/attacks?fresh=1'); qc.setQueryData(['proof-attacks'], v); setFresh('idle') } catch { setFresh('error') }
  }
  const d = q.data
  const layers = d ? [...new Set(d.attacks.map((a) => a.layer))] : []
  // While a fresh run is in flight the server answers once, at the end. The bar estimates progress from the last
  // run's duration and says so; it never shows the final count before the real answer arrives.
  const total = d?.total ?? 41
  const est = d ? Math.max(1500, d.took_ms) : 12_000
  const shown = fresh === 'busy' ? Math.min(total - 1, Math.floor(((now - started) / est) * total)) : total
  return (
    <div className="bl" data-testid="break-it-live" data-state={fresh}>
      <div className="bl-head">
        <div>
          <p className="bl-score" aria-live="polite">
            {fresh === 'busy' ? <><b>{shown}/{total}</b> running…</> : d ? <><b>{d.passed}/{d.total}</b> dry-run catalogue attacks refused</> : 'Loading the live attack catalogue…'}
          </p>
          {d && (d.carried_forward?.length ?? 0) > 0 ? (
            <p className="bl-carried" data-testid="break-carried">Last verified{d.last_verified_at ? <> <time dateTime={d.last_verified_at}>{fmtUtc(d.last_verified_at)}</time></> : null}: {d.carried_forward!.length} attack{d.carried_forward!.length === 1 ? '' : 's'} got no answer from the node in this run and show{d.carried_forward!.length === 1 ? 's' : ''} the last verified result.</p>
          ) : null}
          {d && !(d.carried_forward?.length ?? 0) && d.last_verified_at ? (
            <p className="bl-carried bl-carried--ok" data-testid="break-last-verified">Last verified <time dateTime={d.last_verified_at}>{fmtUtc(d.last_verified_at)}</time>: every attack got an answer in this run.</p>
          ) : null}
          <p className="bl-sub">{d ? <>Last run <time dateTime={d.generated_at}>{new Date(d.generated_at).toISOString().slice(11, 16)} UTC, {ago(d.generated_at, now)}</time>, took {(d.took_ms / 1000).toFixed(1)} s · {d.distinct_chain_codes} distinct contract refusal codes · book {d.book}. No wallet, nothing sent, no fee.</> : 'Contract dry runs plus production API code.'}</p>
        </div>
        <div className="bl-actions">
          <VerifiedModuleBadge />
          <button type="button" className="bl-btn" onClick={() => void rerun()} disabled={fresh === 'busy'} data-testid="break-rerun">{fresh === 'busy' ? 'Running every attack…' : `Run all ${total} again, live`}</button>
        </div>
      </div>
      {fresh === 'busy' ? (
        <div className="bl-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={shown} aria-label="Attacks run (estimated from the last run's timing)" data-testid="break-progress">
          <i style={{ transform: `scaleX(${shown / total})` }} />
          <small>Estimated from the last run’s timing; the real result replaces it when the server answers.</small>
        </div>
      ) : null}
      {fresh === 'error' ? <p className="bl-sub">The re-run is limited to 2 a minute. The list below is the last live run.</p> : null}
      {d ? (
        <ul className="bl-sum" aria-label="Per group" data-testid="break-summary">
          {layers.map((l) => {
            const xs = d.attacks.filter((a) => a.layer === l)
            const ok = xs.filter((a) => a.pass).length
            return <li key={l} className={ok === xs.length ? 'is-pass' : 'is-fail'}><b>{ok}/{xs.length}</b><span>{LAYER[l] ?? l}</span></li>
          })}
        </ul>
      ) : null}
      {d ? layers.map((l) => {
        const xs = d.attacks.filter((a) => a.layer === l)
        const ok = xs.filter((a) => a.pass).length
        return (
          <details key={l} className="bl-group" open={ok < xs.length}>
            <summary><h3>{LAYER[l] ?? l} <span>{ok}/{xs.length} refused</span></h3></summary>
            <ul>
              {xs.map((a) => (
                <li key={a.id} className={a.pass ? 'is-pass' : 'is-fail'} data-testid={`attack-${a.id}`}>
                  <span className="bl-mark" aria-hidden>{a.pass ? '✓' : '!'}</span>
                  <span className="bl-t"><b>{a.title}</b><small>{a.plain}</small></span>
                  <span className="bl-got"><code>{a.got ?? '—'}</code><small>{a.carried_forward ? 'last verified' : a.pass ? 'refused' : 'NOT refused'}</small>{a.last_verified_at ? <small className="bl-lv" title={a.last_verified_note}>{a.carried_forward ? '' : 'last verified '}{fmtUtc(a.last_verified_at)}</small> : null}</span>
                </li>
              ))}
            </ul>
          </details>
        )
      }) : null}
    </div>
  )
}
