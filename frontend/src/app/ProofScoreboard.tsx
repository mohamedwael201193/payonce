// Attack scoreboard with a badge-only baseline, and "Run it live". Every row comes from the anchored run
// (GET /api/proof/scoreboard): the node's answer, what a badge check alone did on the same row, the row hash and
// the anchor transactions. `npx payonce-pq-verify attacks` re-runs the same rows on a node without this API.
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { walletApi, WalletApiError } from '../wallet/api'

type Row = { id: string; title: string; source: string; expected: (number | string)[]; got: number | string; refused: boolean; pass: boolean; badge_only: string; badge_detail: string; row_hash: string; control: boolean; recorded_tx: string | null }
type Board = { headline: string; control_rows?: number; refused: number; refused_with_expected_code: number; attacks: number; badge_only_stops: number; ran_at: string; set_sha256: string; set_anchor_tx: string; run_anchor_tx: string; rows_root: string; rerun: string; badge_only_rule: string; boundary: { does: string[]; does_not: string[] }; rows: Row[] }
type LiveRun = { at: string; payment_tx: string; receipt_hash: string | null; anchor_tx: string | null; verdict: string | null; amount_ccd: string; verify_url: string; anchor_error: string | null; operated_by: string; guard: { order: number; id: string; ok: boolean }[]; parties: Record<string, { account: string; label: string }> }
const ex = (tx: string) => `https://ccdexplorer.io/testnet/transaction/${tx}`
const short = (h: string) => `${h.slice(0, 10)}…`

export function BadgeBoundary({ b }: { b: Board['boundary'] }) {
  return (
    <div className="grid gap-3 md:grid-cols-2" data-testid="badge-boundary">
      <div className="rounded-[10px] border border-po-line bg-po-paper p-4">
        <h3 className="text-sm font-semibold">A Verified by Concordium badge DOES</h3>
        <ul className="mt-2 list-disc pl-5 text-sm">{b.does.map((x) => <li key={x}>{x}</li>)}</ul>
      </div>
      <div className="rounded-[10px] border border-po-line bg-po-paper p-4">
        <h3 className="text-sm font-semibold">A badge DOES NOT</h3>
        <ul className="mt-2 list-disc pl-5 text-sm">{b.does_not.map((x) => <li key={x}>{x}</li>)}</ul>
      </div>
    </div>
  )
}

export function RunItLive() {
  const [busy, setBusy] = useState(false)
  const [run, setRun] = useState<LiveRun | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const go = async () => {
    setBusy(true); setNote(null)
    try { setRun(await walletApi<LiveRun>('/api/proof/live-run', { method: 'POST', body: {} })) }
    catch (e) {
      const err = e as WalletApiError
      setNote(err.message)
      const last = (err.extra?.last_run ?? null) as LiveRun | null
      if (last?.payment_tx) setRun(last)
    } finally { setBusy(false) }
  }
  return (
    <div className="rounded-[10px] border border-po-line bg-po-paper p-4" data-testid="run-it-live">
      <h3 className="text-base font-semibold">Run it live</h3>
      <p className="mt-1 text-sm text-po-grey">PayOnce’s own buyer agent pays devmo (Test IDP Business, testnet) 0.01 CCD over x402. The payee check runs first, the sponsor pays the fee, the receipt is anchored, and your browser then re-derives it from the chain. All parties are PayOnce-operated test accounts. One run per visitor every 3 minutes, 30 a day.</p>
      <button type="button" className="mt-3 rounded-[8px] bg-po-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void go()} disabled={busy} data-testid="run-it-live-button">{busy ? 'Paying on testnet… (about 20 s)' : 'Run it live'}</button>
      {note ? <p className="mt-2 text-sm" role="status">{note}{run ? ' Showing the last run.' : ''}</p> : null}
      {run ? (
        <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-po-grey">Payment</dt><dd className="font-mono"><a className="underline" href={ex(run.payment_tx)} target="_blank" rel="noreferrer">{short(run.payment_tx)}</a> · {run.amount_ccd} CCD · {run.verdict ?? '-'}</dd>
          <dt className="text-po-grey">Checks before paying</dt><dd>{run.guard.length ? `${run.guard.filter((g) => g.ok).length}/${run.guard.length} ok, in order, fail-closed` : '-'}</dd>
          <dt className="text-po-grey">Receipt hash</dt><dd className="font-mono">{run.receipt_hash ? short(run.receipt_hash) : '-'}</dd>
          <dt className="text-po-grey">Anchor</dt><dd className="font-mono">{run.anchor_tx ? <a className="underline" href={ex(run.anchor_tx)} target="_blank" rel="noreferrer">{short(run.anchor_tx)}</a> : run.anchor_error ?? '-'}</dd>
          <dt className="text-po-grey">Check it yourself</dt><dd><a className="underline font-semibold" href={run.verify_url} data-testid="run-it-live-verify">Verify from chain in your browser</a></dd>
        </dl>
      ) : null}
    </div>
  )
}

export function ProofScoreboard() {
  const q = useQuery({ queryKey: ['proof-scoreboard'], queryFn: () => walletApi<Board>('/api/proof/scoreboard'), staleTime: 300_000, retry: 1 })
  const b = q.data
  return (
    <section className="flex flex-col gap-4" data-testid="proof-scoreboard" aria-labelledby="scoreboard-h">
      <h2 id="scoreboard-h" className="text-xl font-semibold">{b ? `${b.refused} of ${b.attacks} anchored attacks refused on chain, ${b.refused_with_expected_code} with the exact refusal code` : 'Anchored attack scoreboard'}</h2>
      {q.isLoading ? <p aria-busy="true">Loading the anchored run…</p> : null}
      {q.isError ? <p role="alert">The scoreboard did not load. Run <code>npx payonce-pq-verify attacks</code> to see the same rows from a node.</p> : null}
      {b ? (
        <>
          <p className="text-sm">This is the anchored set of {b.attacks} attacks, executed on Concordium testnet{b.control_rows ? ` (the command line prints ${b.attacks + b.control_rows} rows: these ${b.attacks} plus ${b.control_rows} honest control that pays)` : ''}. A badge check alone stops {b.badge_only_stops}. The 40-attack dry-run catalogue on the judges page re-runs every attack on demand; the two sets are different views of the same contract.</p>
          <p className="text-sm text-po-grey">Each row is the exact transaction an attacker would send, run by a Concordium testnet node as a dry run (or a refusal the chain recorded). Next to it, the same row through a badge check alone: {b.badge_only_rule} The attack set was anchored <a className="underline" href={ex(b.set_anchor_tx)} target="_blank" rel="noreferrer">before the run</a> and the run itself <a className="underline" href={ex(b.run_anchor_tx)} target="_blank" rel="noreferrer">after it</a>. Re-run it from your machine: <code className="font-mono">{b.rerun}</code></p>
          <BadgeBoundary b={b.boundary} />
          <div className="overflow-x-auto rounded-[10px] border border-po-line">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-po-paper"><tr><th className="p-2">Attack</th><th className="p-2">PayOnce</th><th className="p-2">Badge check alone</th><th className="p-2">Row hash</th><th className="p-2">Anchor</th></tr></thead>
              <tbody>
                {b.rows.map((r) => (
                  <tr key={r.id} className="border-t border-po-line" data-testid={`score-row-${r.id}`}>
                    <td className="p-2">{r.title}<div className="text-xs text-po-grey">{r.source}{r.recorded_tx ? <> · <a className="underline" href={ex(r.recorded_tx)} target="_blank" rel="noreferrer">recorded tx</a></> : null}</div></td>
                    <td className="p-2 font-semibold" style={{ color: r.control || r.pass ? 'var(--po-ok)' : 'var(--po-bad)' }}>{r.control ? 'pays (honest control)' : r.refused ? `refused (${r.got})` : 'let through'}{!r.control && !r.pass ? <div className="text-xs font-normal">expected {r.expected.join(' or ')}</div> : null}</td>
                    <td className="p-2" style={{ color: r.badge_only === 'stops' ? 'var(--po-ok)' : 'var(--po-bad)' }}>{r.badge_only}<div className="text-xs text-po-grey">{r.badge_detail}</div></td>
                    <td className="p-2 font-mono text-xs">{short(r.row_hash)}</td>
                    <td className="p-2 font-mono text-xs"><a className="underline" href={ex(b.run_anchor_tx)} target="_blank" rel="noreferrer">{short(b.run_anchor_tx)}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-po-grey">Run {new Date(b.ran_at).toUTCString()} · attack set sha256 {short(b.set_sha256)} · rows root {short(b.rows_root)}</p>
        </>
      ) : null}
      <RunItLive />
    </section>
  )
}
