// "Preview before you pay" in the guided pay flow: the verdict and what the contract will do, before signing.
import type { CheckPayee } from '../dash/contracts'
import { contractOutcome } from './preview'
import { DECISION, PREVIEW_PAYER, STEP_LABEL, decisionKey, outcomeText, useContractPreview } from './contractPreview'
import './shell-pages.css'

export function PayPreview({ verdict, payable, seller, payee, name, paid, payableId }: { verdict: CheckPayee['verdict']; payable: boolean; seller?: string | null; payee?: string | null; name?: string | null; paid?: boolean; payableId?: number | null }) {
  const o = paid
    ? { title: 'This invoice is already paid', text: 'A second payment is refused by the contract (reject -5). Nothing more will be sent.', tone: 'ok' as const }
    : contractOutcome(verdict, payable)
  const q = useContractPreview(seller ?? null, payee ?? null, name?.trim() || null, { payer: PREVIEW_PAYER, payable: payableId ?? null })
  const d = q.data
  const dk = d ? decisionKey(d) : undefined
  const dec = dk ? DECISION[dk] : null
  const runs = d?.contract?.dry_runs ?? []
  return (
    <div className={`po-app pv pv--${o.tone}`} style={{ minHeight: 0, background: 'none' }} data-testid="preview-before-pay">
      <p className="pv__k">{paid ? 'Preview after pay · nothing more is signed or sent' : 'Preview before you pay · nothing is signed or sent'}</p>
      <p className="pv__t">{o.title}</p>
      <p className="pv__s">{o.text}</p>
      {payee && name?.trim() ? (
        <div className="pv__live" data-testid="preview-live-decision">
          {q.isError ? <p className="pv__s" role="status">The preview is taking longer than usual. Your check result above still stands. <button type="button" className="pv__retry" onClick={() => void q.refetch()}>Try the preview again</button></p> : !d ? <p className="pv__s">Asking the contract, as a dry run…</p> : (
            <>
              {dec ? <p className={`pvstep__dec is-${dec.tone}`}><span>Decision</span> <b>{dec.label}</b></p> : null}
              {d.why ? <p className="pv__s">{d.why}</p> : null}
              {runs.length ? (
                <ul className="pv__runs">
                  {runs.map((r, i) => { const x = outcomeText(r); return <li key={`${r.step}-${i}`} className={`is-${x.tone}`}><span>{STEP_LABEL[r.step] ?? r.step}</span><b>{x.text}</b></li> })}
                </ul>
              ) : null}
              <p className="pv__how">Node dry runs on the payee book {d.contract?.book ?? '<13173,0>'}. Nothing is signed or sent. Agents get the same answer from the MCP tool <code>preview_payment</code>.</p>
            </>
          )}
        </div>
      ) : null}
    </div>
  )
}
