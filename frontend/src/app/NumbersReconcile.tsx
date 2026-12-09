// One small table that reconciles every attack and refusal number on the site. Each row has its own label and basis;
// every value is read live from the public API at page load. Nothing is typed here.
import { useQuery } from '@tanstack/react-query'
import { walletApi } from '../wallet/api'

type Attacks = { passed: number; total: number; generated_at?: string; last_verified_at?: string }
type Board = { refused: number; attacks: number; refused_with_expected_code: number; ran_at: string }
type Stats = { refused_on_chain_since_deploy?: number; sources?: { refused_on_chain_since_deploy?: { recorded_count?: number; live_count?: number; as_of?: string } } }
type Run = { totals?: { paid: number; refused: number }; decisions?: unknown[]; generated_at?: string; at?: string }

const when = (iso?: string) => (iso ? `${iso.slice(0, 16).replace('T', ' ')} UTC` : 'live')

export function NumbersReconcile() {
  const att = useQuery({ queryKey: ['num-attacks'], queryFn: () => walletApi<Attacks>('/api/proof/attacks'), staleTime: 120_000, retry: 1 })
  const board = useQuery({ queryKey: ['proof-scoreboard'], queryFn: () => walletApi<Board>('/api/proof/scoreboard'), staleTime: 300_000, retry: 1 })
  const stats = useQuery({ queryKey: ['num-stats'], queryFn: () => walletApi<Stats>('/api/stats'), staleTime: 120_000, retry: 1 })
  const run = useQuery({ queryKey: ['num-run'], queryFn: () => walletApi<Run>('/api/agent/latest'), staleTime: 120_000, retry: 1 })
  const a = att.data; const b = board.data; const s = stats.data; const r = run.data
  const src = s?.sources?.refused_on_chain_since_deploy
  const rows: { surface: string; label: string; value: string; basis: string; at: string }[] = [
    { surface: 'Home gauge, /try, /app, judges strip', label: 'Attack catalogue, dry runs refused', value: a ? `${a.passed}/${a.total}` : '…', basis: 'Every attack in the catalogue re-run on the real contract as a dry run: nothing is sent and no fee is paid. Re-run on demand.', at: when(a?.last_verified_at ?? a?.generated_at) },
    { surface: 'Proof scoreboard, README', label: 'Anchored executed run, refused with the exact code', value: b ? `${b.refused_with_expected_code}/${b.attacks}` : '…', basis: 'The anchored set of executed attacks (rows hash-chained, anchored on chain). A fixed, published set; a different set from the catalogue above.', at: when(b?.ran_at) },
    { surface: 'Stats, dashboard card', label: 'Chain-rejected transactions since deploy', value: s?.refused_on_chain_since_deploy != null ? String(s.refused_on_chain_since_deploy) : '…', basis: src ? `Distinct transaction hashes the chain rejected: ${src.recorded_count} from recorded evidence files plus ${src.live_count} logged live by this server. It counts transactions, not attacks.` : 'Distinct transaction hashes the chain rejected, recorded plus logged live.', at: when(src?.as_of) },
    { surface: 'Home dashboard list', label: 'Latest agent run: paid once and refused', value: r?.totals ? `${r.totals.paid} paid · ${r.totals.refused} refused` : (r?.decisions ? `${r.decisions.length} decisions` : '…'), basis: 'A rolling window: the decisions of the newest agent run only. It changes with each run.', at: when(r?.generated_at ?? r?.at) },
  ]
  return (
    <div className="overflow-x-auto" data-testid="numbers-reconcile">
      <table className="w-full min-w-[640px] border-collapse text-left text-[14px]">
        <caption className="pb-2 text-left text-[14px] text-po-grey">Each number has its own label and basis. Values are read live from the API.</caption>
        <thead>
          <tr className="border-b border-po-line"><th className="py-2 pr-3">Where it shows</th><th className="py-2 pr-3">Label</th><th className="py-2 pr-3">Value</th><th className="py-2 pr-3">Basis</th><th className="py-2">Read</th></tr>
        </thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.label} className="border-b border-po-line align-top">
              <td className="py-2 pr-3">{x.surface}</td><td className="py-2 pr-3 font-medium">{x.label}</td><td className="py-2 pr-3 font-semibold tabular-nums">{x.value}</td><td className="py-2 pr-3">{x.basis}</td><td className="py-2 whitespace-nowrap">{x.at}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
