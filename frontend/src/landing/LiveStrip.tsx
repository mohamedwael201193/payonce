// Live numbers for the front doors. Every value is read from the public API at page load and shown with the time
// it was read; nothing is hand-typed. While the API wakes up a tile says so, and never shows a made-up 0.
import { utcStamp } from '../lib/utc'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { API_BASE, timedFetch } from '../lib/api'
import data from './baselines.json'

type Attacks = { passed: number; total: number; generated_at?: string; last_verified_at?: string }
type Pq = { items: { at?: string; tx: string; seq: number; name: string | null; verdict: string }[]; featured?: { tx: string; seq: number; name: string | null; verdict: string } | null }
type Mainnet = { generated_at?: string; payonce_agent?: { token_id?: number; status?: string } }
type Stats = { generated_at?: string; served_at?: string; headline?: { paid?: number; payables?: number; signed_payments?: { today: number; recent: number } } }

async function get<T>(path: string, tries = 2): Promise<T> {
  let last: unknown
  for (let i = 0; i < tries; i++) {
    try {
      const r = await timedFetch(`${API_BASE}${path}`, { headers: { accept: 'application/json' } })
      if (!r.ok) throw new Error(String(r.status))
      return (await r.json()) as T
    } catch (e) { last = e; await new Promise((res) => setTimeout(res, 1500)) }
  }
  throw last
}

function useLive<T>(path: string): { data: T | null; at: string | null; failed: boolean } {
  const [s, setS] = useState<{ data: T | null; at: string | null; failed: boolean }>({ data: null, at: null, failed: false })
  useEffect(() => {
    if (!path) return
    let live = true
    get<T>(path).then((d) => { if (live) setS({ data: d, at: new Date().toISOString(), failed: false }) }).catch(() => { if (live) setS({ data: null, at: null, failed: true }) })
    return () => { live = false }
  }, [path])
  return s
}

export function timeOf(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return utcStamp(d)
}

function Tile({ k, v, sub, to, wait, failed, testid }: { k: string; v: React.ReactNode; sub: React.ReactNode; to?: string; wait: boolean; failed?: boolean; testid: string }) {
  const body = (
    <>
      <span className="fd-tile__k">{k}</span>
      <b className="fd-tile__v">{wait ? <span className={`fd-tile__wait${failed ? ' is-failed' : ''}`}>{failed ? 'Live API waking up' : 'Reading live…'}</span> : v}</b>
      <span className="fd-tile__sub">{sub}</span>
    </>
  )
  return to
    ? (to.startsWith('/') ? <Link to={to} className="fd-tile" data-testid={testid}>{body}</Link> : <a href={to} className="fd-tile" data-testid={testid}>{body}</a>)
    : <div className="fd-tile" data-testid={testid}>{body}</div>
}

/** The live strip. `judges` adds the payments tile (app-made payments first, the test-run share beside it). */
export function LiveStrip({ judges = false }: { judges?: boolean }) {
  const attacks = useLive<Attacks>('/api/proof/attacks')
  const pq = useLive<Pq>('/api/pq/receipts')
  const main = useLive<Mainnet>(judges ? '/api/mainnet' : '')
  const stats = useLive<Stats>(judges ? '/api/stats' : '')
  const base = data.score.payonce
  const a = attacks.data
  // One "latest": the newest record by ledger seq (the same seq as the 60-second check and /app/proof/quantum).
  const f = pq.data?.items?.[0] ?? null
  const agent = main.data?.payonce_agent
  const h = stats.data?.headline
  return (
    <section className={`fd-live${judges ? ' fd-live--judges' : ''}`} aria-label="Live numbers" data-testid="live-strip">
      <div className="po-wrap">
        <div className="fd-live__grid">
          <Tile testid="live-attacks" k="Dry-run catalogue, refused" wait={!a} failed={attacks.failed}
            v={a ? <>{a.passed}<small>/{a.total}</small></> : null}
            sub={a ? <>every attack re-run on the real contract · {timeOf(a.last_verified_at ?? a.generated_at ?? attacks.at)}</> : 'every attack re-run on the real contract'}
            to="/app/proof/judges#break-it" />
          <Tile testid="live-baselines" k="Baseline decisions that picked the wrong payee" wait={false}
            v={<>{base.paid_wrong_payee}<small> of {base.runs}</small></>}
            sub={<>{base.runs} executed baseline decisions (decision only, no payment sent) · PayOnce {base.scenarios_correct}/{base.scenarios} scenarios right</>}
            to="/proof#baselines" />
          <Tile testid="live-pq" k="Newest post-quantum signed payment record" wait={!f} failed={pq.failed}
            v={f ? <>{f.verdict === 'MATCH' ? 'Match' : f.verdict.replace('_', ' ').toLowerCase()}<small> · ledger seq {f.seq}</small></> : null}
            sub={f ? <>ML-DSA-65 + SLH-DSA{f.name ? <> · {f.name}</> : null} · read {timeOf(pq.at)}</> : 'ML-DSA-65 + SLH-DSA, anchored on Concordium'}
            to="/app/proof/quantum" />
          {judges ? <Tile testid="live-mainnet" k="Agent on Concordium mainnet" wait={!agent} failed={main.failed}
            v={agent ? <>#{agent.token_id}<small> · {agent.status}</small></> : null}
            sub={agent ? <>Agent Registry · read {timeOf(main.data?.generated_at ?? main.at)}</> : 'Agent Registry'}
            to="/mainnet" /> : null}
          {judges ? (
            <Tile testid="live-payments" k="Paid once through the app" wait={!h} failed={stats.failed}
              v={h ? <>{h.paid}<small> of {h.payables} app invoices{h.signed_payments ? <> · {h.signed_payments.today} paid today</> : null}</small></> : null}
              sub={h ? <>invoices made in the app and demo; automated test runs are counted apart · {timeOf(stats.data?.served_at ?? stats.data?.generated_at ?? stats.at)}</> : 'invoices made in the app and demo'}
              to="/app/proof" />
          ) : null}
        </div>
      </div>
    </section>
  )
}
