import { PqCard } from './PqCard'
import { Journey } from './Journey'
// /app: the S1 light overview. Four KPI cards (paid once, stopped, attacks refused, vs baselines) with count-up and
// sparklines from the real run; an Activity list of the agent's real decisions, newest first, with dates and
// rubber-stamp verdicts; on the right a black thermal printer that prints the latest real receipt.
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { useDocumentTitle } from '../app/hooks'
import { activityOf, useAttacks, useRun, BASELINES, stamp, type ActivityRow } from './shellData'
import { Kpi, Stamp, ThermalPrinter, VerifyLink } from './parts'
import { MandateCaps } from './Mandate'
import { HirePayOnce } from './Hire'
import { useQuery } from '@tanstack/react-query'
import { walletApi } from '../wallet/api'
import './shell-pages.css'

type StatsHead = { served_at?: string; generated_at?: string; headline?: { paid?: number; payables?: number; signed_payments?: { recent: number; today: number; latest_at: string | null } } }
type PqItem = { at: string; tx: string; seq: number; name?: string | null; verdict: string; payee: string }

/** App-made payments first, read live from /api/stats; automated test runs are kept apart, never added in. */
function AppPayments() {
  const q = useQuery({ queryKey: ['stats-headline'], queryFn: () => walletApi<StatsHead>('/api/stats'), staleTime: 120_000, retry: 1 })
  const h = q.data?.headline
  if (!h || h.paid == null) return null
  const at = q.data?.served_at ?? q.data?.generated_at
  return (
    <p className="kpi-split" data-testid="kpi-split">
      <b>{h.paid}</b> of <b>{h.payables}</b> invoices made in the app and demo are paid once
      {h.signed_payments ? <>; <b>{h.signed_payments.today}</b> payments today and <b>{h.signed_payments.recent}</b> recent ones carry a post-quantum signed record{h.signed_payments.latest_at ? <>, newest <time dateTime={h.signed_payments.latest_at}>{stamp(h.signed_payments.latest_at)}</time></> : null}</> : null}. Automated test runs are counted apart.
      {at ? <> Read <time dateTime={at}>{stamp(at)}</time>.</> : null} <Link className="sx-link" to="/app/proof">See every receipt</Link>
    </p>
  )
}

function cumulative(rows: ActivityRow[], kind: 'paid' | 'stopped'): number[] {
  // Oldest to newest, so the line reads left to right through the run.
  const chrono = [...rows].sort((a, b) => a.order - b.order)
  let n = 0
  const out = [0]
  for (const r of chrono) { if (r.kind === kind) n += 1; out.push(n) }
  return out
}

export function ActivityList({ rows, limit }: { rows: ActivityRow[]; limit?: number }) {
  const still = useReducedMotion()
  const shown = limit ? rows.slice(0, limit) : rows
  if (!shown.length) return <p className="sx-muted">Loading the agent’s last run…</p>
  return (
    <ol className="act" data-testid="activity">
      {shown.map((r, i) => (
        <motion.li key={r.key} initial={still ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i, duration: 0.4 }}>
          <span className="act__name" title={[r.name, r.subject, r.amount].filter(Boolean).join(' · ')}>
            {r.href ? <Link to={r.href}><b>{r.name}</b></Link> : <b>{r.name}</b>}
            <small>{r.subject}</small>
          </span>
          <span className="act__amt">{r.amount ?? '—'}</span>
          <time className="act__when" dateTime={r.at ?? undefined}>{r.at ? stamp(r.at) : ''}</time>
          <span className="act__stamp"><Stamp text={r.stamp} tone={r.kind === 'paid' ? 'ok' : 'bad'} delay={0.15 + 0.08 * i} /></span>
        </motion.li>
      ))}
    </ol>
  )
}

export function OverviewPage() {
  useDocumentTitle('Overview · PayOnce')
  const loaded = useRun()
  const attacks = useAttacks()
  const live = useQuery({ queryKey: ['pq-receipts-live'], queryFn: () => walletApi<{ items: PqItem[] }>('/api/pq/receipts?limit=6'), staleTime: 60_000, retry: 1 })
  const liveRows: ActivityRow[] = (live.data?.items ?? []).slice(0, 6).map((x, i) => ({
    key: `live-${x.tx}`, name: x.name ?? 'Payee', subject: `Live payment · verdict ${x.verdict === 'MATCH' ? 'Match' : x.verdict.replace('_', ' ').toLowerCase()} · record #${x.seq}`,
    amount: null, kind: 'paid', stamp: 'PAID ONCE', at: x.at, order: 1e6 - i, href: `/verify/${x.tx}`,
  } as ActivityRow))
  const rows = loaded ? activityOf(loaded.run) : []
  const paid = rows.filter((r) => r.kind === 'paid')
  const stopped = rows.filter((r) => r.kind === 'stopped')
  const latest = paid[0]
  const runAt = loaded ? loaded.run.finished_at ?? loaded.run.started_at : null
  const base = BASELINES
  return (
    <div className="ovw" data-testid="overview-s1">
      <Journey />
      <div className="kpis" data-testid="kpis">
        <Kpi value={loaded ? paid.length : null} label="paid once" tone="ok" spark={{ values: cumulative(rows, 'paid'), label: 'Invoices paid, cumulative through the run' }} sub="in the latest agent run, each exactly once" delay={0} testid="kpi-paid" />
        <Kpi value={loaded ? stopped.length : null} label="stopped" tone="bad" spark={{ values: cumulative(rows, 'stopped'), label: 'Invoices stopped before any money moved, cumulative' }} sub="refused before any money moved" delay={0.06} testid="kpi-stopped" />
        <Kpi value={attacks.data ? attacks.data.passed : null} total={attacks.data?.total} label="attacks refused, dry-run catalogue" spark={{ values: attacks.data ? [0, attacks.data.passed] : [0] , label: 'Attacks refused' }} href="/app/proof/judges#break-it" sub="dry-run catalogue, live" delay={0.12} testid="kpi-attacks" />
        <Kpi value={base.payonce.scenarios_correct} total={base.payonce.scenarios} label="vs baselines" spark={{ values: [base.naive.scenarios_correct, base.wallet_binding.scenarios_correct, base.escrow_payout_hold.scenarios_correct, base.payonce.scenarios_correct], label: 'Scenarios right: naive, wallet binding, payout hold, PayOnce' }} href="/#baselines" sub={`payout-hold baseline ${base.escrow_payout_hold.scenarios_correct}/12`} delay={0.18} testid="kpi-baselines" />
      </div>
      <AppPayments />
      <PqCard />
      <div className="ovw-main">
        <section className="sx-card" aria-labelledby="act-h">
          <div className="sx-card__head">
            <h2 id="act-h">Activity</h2>
            <span className="sx-muted" data-testid="activity-run">
              {loaded ? <>{loaded.source === 'live' ? 'Latest agent run' : 'Agent run'}{runAt ? <>, <time dateTime={runAt}>{stamp(runAt)}</time></> : null} · newest first</> : 'Loading…'}
            </span>
          </div>
          {liveRows.length ? <><p className="sx-muted" data-testid="activity-live">Live payments, newest first</p><ActivityList rows={liveRows} /><p className="sx-muted" style={{ marginTop: 12 }}>The agent’s recorded run</p></> : null}
          <ActivityList rows={rows} />
          <p className="sx-muted" style={{ marginTop: 12 }}><Link className="sx-link" to="/app/pay/agents">All agent payments</Link></p>
        </section>
        <section className="sx-card sx-card--key" aria-labelledby="prn-h" data-testid="overview-printer">
          <div className="sx-card__head">
            <h2 id="prn-h">Latest receipt</h2>
            <span className="sx-muted">printed from the chain</span>
          </div>
          {latest ? (
            <ThermalPrinter
              testid="latest-receipt"
              heading="Paid once"
              sub={`to ${latest.name}`}
              lines={[
                { k: 'Invoice', v: latest.payable ?? '—' },
                { k: 'Amount', v: latest.amount ?? '—' },
                { k: 'Check', v: 'Match' },
                { k: 'Paid at', v: latest.at ? stamp(latest.at) : runAt ? stamp(runAt) : '—' },
              ]}
              stampText="Paid once"
              action={latest.href ? <VerifyLink to={latest.href} /> : null}
            />
          ) : <p className="sx-muted">Loading the latest receipt…</p>}
        </section>
      </div>
      <MandateCaps />
      <HirePayOnce />
    </div>
  )
}
