// /for-judges opens here: the failure case in about 60 seconds, no wallet, testnet only.
//   1  an impostor payee is checked against the invoice name: NO MATCH
//   2  a real finalized contract refusal (-28) on the explorer; the step is absent when no such transaction is on record
//   3  the real payee is paid once (one throttled live run: 1 per 3 minutes, 30 per day, the last run shown when throttled)
//   4  the newest post-quantum signed record is verified in this browser
//   5  one byte is changed in that record and the same check fails
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { walletApi } from '../wallet/api'
import { dashApi } from '../dash/contracts'
import { RunItLive } from '../app/ProofScoreboard'
import { survives, verifyInBrowser, walletProxyStatus, type PqKey, type PqReceipt, type PqRow } from '../app/pq'
import { usePqReceipts } from '../app/PqSignature'
import { utcStamp } from '../lib/utc'
import { EXPLORER_TX } from '../lib/tokens'
import './failurecase.css'

/** A demonstration payee we operate: registered as "PayOnce Labs". The invoice below names devmo, so it is an impostor for this invoice. */
export const IMPOSTOR = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB'
const INVOICE_NAME = 'devmo'
const SELLER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB'

type ScoreRow = { id: string; title: string; got: number | string; expected: (number | string)[]; recorded_tx: string | null; kind?: string }
type Board = { rows: ScoreRow[] }

/** The first anchored row whose finalized transaction was refused with -28 (PayeeNotBound). None on record: no step. */
export const finalizedRefusal = (b: Board | undefined): ScoreRow | null =>
  b?.rows?.find((r) => Number(r.got) === -28 && r.recorded_tx && /^[0-9a-f]{64}$/i.test(r.recorded_tx)) ?? null

function flipByte(r: PqReceipt): PqReceipt {
  const c = structuredClone(r)
  const p = c.record.payment.payee
  c.record.payment.payee = p.slice(0, -1) + (p.slice(-1) === 'a' ? 'b' : 'a')
  return c
}

export function FailureCase() {
  const check = useQuery({ queryKey: ['fc-impostor'], queryFn: () => dashApi.checkPayee(SELLER, IMPOSTOR, INVOICE_NAME), staleTime: 60_000, retry: 1 })
  const board = useQuery({ queryKey: ['fc-board'], queryFn: () => walletApi<Board>('/api/proof/scoreboard'), staleTime: 300_000, retry: 1 })
  const list = usePqReceipts()
  const refusal = finalizedRefusal(board.data)
  const newest = list.data?.items?.[0] ?? null
  const [rows, setRows] = useState<{ base: PqRow[]; bad: PqRow[] | null } | null>(null)
  const [busy, setBusy] = useState<'verify' | 'tamper' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const verify = async (tamper: boolean) => {
    if (!newest) return
    setBusy(tamper ? 'tamper' : 'verify'); setErr(null)
    try {
      const [rc, key] = await Promise.all([walletApi<PqReceipt>(`/api/pq/receipt/${newest.tx}`), walletApi<PqKey>('/api/pq/key')])
      const base = rows?.base ?? await verifyInBrowser(rc, key, walletProxyStatus)
      const bad = tamper ? await verifyInBrowser(flipByte(rc), key, walletProxyStatus) : rows?.bad ?? null
      setRows({ base, bad })
    } catch { setErr('The record could not be read just now. Try again in a moment.') } finally { setBusy(null) }
  }
  const kept = (rows?.base ?? []).filter(survives)
  const baseOk = kept.length > 0 && kept.every((r) => r.ok)
  const badFail = rows?.bad ? rows.bad.filter(survives).filter((r) => !r.ok).length : 0
  const c = check.data
  let n = 0
  return (
    <section className="fc" id="sixty" aria-labelledby="fc-h" data-testid="failure-case">
      <div className="po-wrap">
        <p className="po-kicker">60 seconds · no wallet · Concordium testnet</p>
        <h2 className="fc__h" id="fc-h">Watch a wrong payee get refused, then a right one get paid.</h2>
        <ol className="fc__steps">
          <li className="fc__step" data-testid="fc-impostor">
            <h3><span>{++n}</span> An impostor account on the invoice</h3>
            <p>The invoice names <b>{INVOICE_NAME}</b> but carries the account of a <b>demonstration payee we operate</b>, registered as PayOnce Labs. This is a live check, not a recording.</p>
            {check.isLoading ? <p className="fc__wait"><i className="ds-skel" aria-label="Checking" /></p>
              : check.isError ? <p className="fc__wait" role="alert">The check did not answer. <button type="button" className="sx-link" onClick={() => void check.refetch()}>Retry</button></p>
                : c ? <p className={`fc__verdict fc__verdict--${c.verdict === 'MATCH' ? 'ok' : 'bad'}`} role="status">{c.verdict === 'NO_MATCH' ? 'NO MATCH' : c.verdict.replace('_', ' ')} <small>registered name: {c.verified_name ?? 'a different name'} · the agent pays nothing</small></p> : null}
          </li>
          {refusal ? (
            <li className="fc__step" data-testid="fc-refusal">
              <h3><span>{++n}</span> The contract refuses it on chain</h3>
              <p>A real finalized transaction rejected with code −28 (payee not bound): <a href={EXPLORER_TX + refusal.recorded_tx} target="_blank" rel="noreferrer">{refusal.recorded_tx!.slice(0, 12)}… on the explorer</a>.</p>
            </li>
          ) : null}
          <li className="fc__step" data-testid="fc-pay">
            <h3><span>{++n}</span> The real payee is paid once</h3>
            <p>One real testnet payment from PayOnce’s buyer agent to devmo. The payee check runs first. Limited to one run every 3 minutes (30 a day); when the limit applies, the last run is shown.</p>
            <RunItLive />
          </li>
          <li className="fc__step" data-testid="fc-verify">
            <h3><span>{++n}</span> The signed record verifies in your browser</h3>
            <p>{newest ? <>Newest post-quantum signed payment record: ledger seq {newest.seq}, {utcStamp(newest.at, { seconds: true })}. Both signatures are checked here, with no server in the loop.</> : 'Loading the newest post-quantum signed record…'}</p>
            <button type="button" className="fc__btn" onClick={() => void verify(false)} disabled={!newest || busy !== null} data-testid="fc-verify-btn">{busy === 'verify' ? 'Verifying…' : 'Verify the record'}</button>
            <div className="fc__slot" aria-live="polite">{rows ? <p className={`fc__verdict fc__verdict--${baseOk ? 'ok' : 'bad'}`} role="status" data-testid="fc-verify-result">{baseOk ? `✓ ${kept.length} of ${kept.length} post-quantum checks pass` : 'A check did not pass'}</p> : null}</div>
          </li>
          <li className="fc__step" data-testid="fc-tamper">
            <h3><span>{++n}</span> Change one byte and it fails</h3>
            <p>The same record with one character of the payee account changed, checked by the same code.</p>
            <button type="button" className="fc__btn fc__btn--ghost" onClick={() => void verify(true)} disabled={!newest || busy !== null} data-testid="fc-tamper-btn">{busy === 'tamper' ? 'Checking…' : 'Flip one byte and verify'}</button>
            <div className="fc__slot" aria-live="polite">{rows?.bad ? <p className={`fc__verdict fc__verdict--${badFail > 0 ? 'bad' : 'ok'}`} role="status" data-testid="fc-tamper-result">{badFail > 0 ? `✗ ${badFail} check${badFail === 1 ? '' : 's'} fail: the edited record is rejected` : 'The edited record was not rejected'}</p> : null}</div>
          </li>
        </ol>
        {err ? <p className="fc__wait" role="alert">{err}</p> : null}
        <p className="fc__more"><Link to="/app/proof/judges#break-it">All 40 dry-run attacks</Link> · <Link to="/app/proof/judges#run-live">Every proof, in order</Link></p>
      </div>
    </section>
  )
}
