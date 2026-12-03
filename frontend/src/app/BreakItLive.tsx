// "Try to break it", no wallet: every attack in the live catalogue (GET /api/proof/attacks). Chain attacks are the
// exact transactions an attacker would send, run by a Concordium node as dry runs (InvokeInstance) on contract v3;
// API, agent and PQ Bridge attacks run the production code. Every answer shown is the real one returned by the API.
import { useQueryClient, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { walletApi } from '../wallet/api'

type Attack = { id: string; layer: string; method: string; title: string; attacker: string; expected: string[]; got: string | null; refused: boolean | null; pass: boolean; plain: string; tx_hash?: string }
type Card = { generated_at: string; took_ms: number; book: string; module: string | null; total: number; passed: number; distinct_chain_codes: number; attacks: Attack[] }
export const MODULE_REF = '8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946'
const LAYER: Record<string, string> = { chain: 'Contract (dry run on chain)', api: 'Payee check (API)', agent: 'Agent guard', pq: 'PQ Bridge' }

export function VerifiedModuleBadge() {
  return (
    <a className="bl-verified" href={`https://ccdexplorer.io/testnet/module/${MODULE_REF}`} target="_blank" rel="noreferrer" data-testid="verified-badge">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      CCDExplorer: source verified · module {MODULE_REF.slice(0, 8)}…
    </a>
  )
}

export function BreakItLive() {
  const qc = useQueryClient()
  const [fresh, setFresh] = useState<'idle' | 'busy' | 'error'>('idle')
  const q = useQuery({ queryKey: ['proof-attacks'], queryFn: () => walletApi<Card>('/api/proof/attacks'), staleTime: 300_000, retry: 1 })
  async function rerun() {
    setFresh('busy')
    try { const v = await walletApi<Card>('/api/proof/attacks?fresh=1'); qc.setQueryData(['proof-attacks'], v); setFresh('idle') } catch { setFresh('error') }
  }
  const d = q.data
  const layers = d ? [...new Set(d.attacks.map((a) => a.layer))] : []
  return (
    <div className="bl" data-testid="break-it-live">
      <div className="bl-head">
        <div>
          <p className="bl-score">{d ? <><b>{d.passed}/{d.total}</b> attacks refused</> : 'Loading the live attack catalogue…'}</p>
          <p className="bl-sub">{d ? <>Run {new Date(d.generated_at).toISOString().slice(11, 16)} UTC in {(d.took_ms / 1000).toFixed(1)} s · {d.distinct_chain_codes} distinct contract refusal codes · book {d.book}. No wallet, nothing sent, no fee.</> : 'Contract dry runs plus production API code.'}</p>
        </div>
        <div className="bl-actions">
          <VerifiedModuleBadge />
          <button type="button" className="bl-btn" onClick={() => void rerun()} disabled={fresh === 'busy'} data-testid="break-rerun">{fresh === 'busy' ? 'Running every attack…' : 'Run them all again, live'}</button>
        </div>
      </div>
      {fresh === 'error' ? <p className="bl-sub">The re-run is limited to 2 a minute. The list below is the last live run.</p> : null}
      {d ? layers.map((l) => (
        <section key={l} className="bl-group" aria-label={LAYER[l] ?? l}>
          <h3>{LAYER[l] ?? l} <span>{d.attacks.filter((a) => a.layer === l).length}</span></h3>
          <ul>
            {d.attacks.filter((a) => a.layer === l).map((a) => (
              <li key={a.id} className={a.pass ? 'is-pass' : 'is-fail'} data-testid={`attack-${a.id}`}>
                <span className="bl-mark" aria-hidden>{a.pass ? '✓' : '!'}</span>
                <span className="bl-t"><b>{a.title}</b><small>{a.plain}</small></span>
                <span className="bl-got"><code>{a.got ?? '—'}</code><small>{a.pass ? 'refused' : 'NOT refused'}</small></span>
              </li>
            ))}
          </ul>
        </section>
      )) : null}
    </div>
  )
}
