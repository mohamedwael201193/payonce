// Shared data for the app shell (S1 light): the payer agent's latest run, the live attack scorecard and the
// baselines, turned into activity rows, KPI numbers and sparklines. Every value comes from a real record.
import { useQuery } from '@tanstack/react-query'
import { useAgentRun, supplierName, stamp } from '../landing/AgentInbox'
import { walletApi } from '../wallet/api'
import type { AgentRun } from '../lib/agentRun'
import baselines from '../landing/baselines.json'

export type ActivityKind = 'paid' | 'stopped'
export interface ActivityRow {
  key: string
  name: string
  subject: string
  amount: string | null
  kind: ActivityKind
  stamp: 'PAID ONCE' | 'STOPPED'
  at: string | null
  href: string | null
  order: number
  seller: string | null
  payable: number | null
  checks: { id: string; label: string; status: string; detail: string }[]
  reason: string | null
  payee: string | null
  fixture: string | null
}

export { stamp }

type Ev = AgentRun['transcript'][number] & { result?: { payable_id?: number | null; job_id?: string | null } | null }
const evText = (e: Ev) => `${e.text ?? ''} ${e.summary ?? ''}`

/** When each decision was settled, from the run's own transcript. Paid: the pay_payable result whose job id names the
 *  payable (job_1515_…). Stopped: the last check_payable result for that payable. Unknown stays null and the UI shows
 *  the run's date instead. */
function timesFor(run: AgentRun): (string | null)[] {
  const t = (run.transcript ?? []) as Ev[]
  return run.decisions.map((d) => {
    const pid = d.payable_id
    if (pid == null) return null
    if (d.outcome === 'paid') {
      const hit = t.find((e) => e.type === 'tool_result' && e.tool === 'pay_payable' && /^paid/i.test(evText(e).trim()) && new RegExp(`job_${pid}_`).test(String(e.result?.job_id ?? '')))
      return hit?.at ?? null
    }
    const hits = t.filter((e) => e.type === 'tool_result' && e.tool === 'check_payable' && e.result?.payable_id === pid)
    return hits.length ? hits[hits.length - 1].at : null
  })
}

export function activityOf(run: AgentRun): ActivityRow[] {
  const times = timesFor(run)
  const runEnd = run.finished_at ?? run.started_at ?? null
  const rows = run.decisions.map((d, i): ActivityRow => {
    const paid = d.outcome === 'paid'
    const seller = d.seller ?? null
    return {
      key: `${d.email_id}-${i}`,
      name: supplierName(d.from),
      subject: d.subject,
      amount: d.facts?.amount_display ? d.facts.amount_display.replace(/(\.\d*?[1-9])0+(?=\s|$)/, '$1').replace(/\.0+(?=\s|$)/, '') : null,
      kind: paid ? 'paid' : 'stopped',
      stamp: paid ? 'PAID ONCE' : 'STOPPED',
      at: times[i] ?? runEnd,
      href: paid && d.payable_id && seller ? `/app/receipt/${seller}/${d.payable_id}` : null,
      order: i,
      seller,
      payable: d.payable_id ?? null,
      checks: (d.checks ?? []).map((c) => ({ id: c.id, label: c.label, status: c.status, detail: c.detail ?? '' })),
      reason: d.reason ?? null,
      payee: d.facts?.payee ?? null,
      fixture: (d as { hostile_fixture?: string | null }).hostile_fixture ?? null,
    }
  })
  // Newest first by the time each decision was settled (from the transcript); ties and unknowns keep run order, reversed.
  return rows.sort((a, b) => {
    if (a.at && b.at && a.at !== b.at) return b.at.localeCompare(a.at)
    return b.order - a.order
  })
}

export function useRun() {
  return useAgentRun()
}

export interface AttacksScore { passed: number; total: number; generated_at: string; attacks?: { pass?: boolean }[] }
export function useAttacks() {
  return useQuery({
    queryKey: ['proof-attacks'],
    queryFn: () => walletApi<AttacksScore>('/api/proof/attacks'),
    staleTime: 300_000,
    retry: 1,
  })
}

export const BASELINES = baselines.score
export const BASELINE_ROWS = baselines.rows

export interface StatusCheck { id: string; required?: boolean; ok: boolean; detail?: string }
export interface StatusReport { ok: boolean; degraded: boolean; checked_at: string; checks: StatusCheck[] }
export function useStatus() {
  return useQuery({
    queryKey: ['api-status'],
    queryFn: async () => {
      const { API_BASE } = await import('../lib/api')
      const r = await fetch(`${API_BASE}/api/status`, { headers: { accept: 'application/json' } })
      if (!r.ok) throw new Error(String(r.status))
      return (await r.json()) as StatusReport
    },
    refetchInterval: 60_000,
    retry: 1,
    staleTime: 30_000,
  })
}
