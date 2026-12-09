// /app/payments, /app/receipts and /app/books: the other shell pages. Each shows real records only.
import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../app/hooks'
import { midTruncate } from '../app/Address'
import { activityOf, useRun, stamp } from './shellData'
import { ActivityList, } from './OverviewPage'
import { Stamp, ThermalPrinter, VerifyLink } from './parts'
import { MandateCaps } from './Mandate'
import { PreviewStep } from './PreviewStep'
import { PREVIEW_EXAMPLES, DEMO_ACCOUNT } from './previewExamples'
import './shell-pages.css'

export function PaymentsPage() {
  useDocumentTitle('Agent payments · PayOnce')
  const loaded = useRun()
  const rows = loaded ? activityOf(loaded.run) : []
  const paid = rows.filter((r) => r.kind === 'paid')
  const stopped = rows.filter((r) => r.kind === 'stopped')
  const runAt = loaded ? loaded.run.finished_at ?? loaded.run.started_at : null
  const totals = loaded?.run.totals
  const spent: string[] = []
  if (totals?.spent?.ccd && totals.spent.ccd !== '0') spent.push(`${Number(totals.spent.ccd) / 1_000_000} CCD`)
  if (totals?.spent?.eudemo && totals.spent.eudemo !== '0') spent.push(`${Number(totals.spent.eudemo) / 1_000_000} EUDemo`)
  return (
    <div className="ovw" data-testid="payments-page">
      <section className="sx-card" aria-labelledby="pm-h">
        <div className="sx-card__head">
          <h2 id="pm-h">The payer agent’s run</h2>
          <span className="sx-muted">{loaded ? <>{loaded.source === 'live' ? 'Latest run' : 'Recorded run'}{runAt ? <>, <time dateTime={runAt}>{stamp(runAt)}</time></> : null} · <code>{loaded.run.run_id}</code></> : 'Loading…'}</span>
        </div>
        <ul className="pm-kpis">
          <li><b>{loaded ? paid.length : '…'}</b><span>paid, exactly once each</span></li>
          <li><b>{loaded ? stopped.length : '…'}</b><span>stopped before any money moved</span></li>
          <li><b>{spent.length ? spent.join(' + ') : '…'}</b><span>spent in this run</span></li>
        </ul>
        <ActivityList rows={rows} />
        <p className="sx-muted" style={{ marginTop: 14 }}><Link className="sx-link" to="/app/proof/agent">Open the full agent run, with its transcript</Link> · <Link className="sx-link" to="/app/proof/history">Every receipt is inside a post-quantum signed history root</Link></p>
      </section>
      <PreviewStep
        seller={DEMO_ACCOUNT}
        payee={DEMO_ACCOUNT}
        name={'PayOnce Labs'}
        examples={PREVIEW_EXAMPLES}
      />
      <MandateCaps />
    </div>
  )
}

export function ReceiptsPage() {
  useDocumentTitle('Receipts · PayOnce')
  const loaded = useRun()
  const rows = loaded ? activityOf(loaded.run).filter((r) => r.kind === 'paid' && r.href) : []
  return (
    <div className="rc-grid" data-testid="receipts-page">
      {rows.map((r) => (
        <article className="sx-card rc-item" key={r.key}>
          <ThermalPrinter
            heading="Paid once"
            sub={`to ${r.name}`}
            lines={[
              { k: 'Invoice', v: r.payable ?? '—' },
              { k: 'Amount', v: r.amount ?? '—' },
              { k: 'Paid at', v: r.at ? stamp(r.at) : '—' },
            ]}
            stampText="Paid once"
            action={<VerifyLink to={r.href!}>Open &amp; verify</VerifyLink>}
          />
        </article>
      ))}
      {!rows.length ? <p className="sx-muted">Loading receipts…</p> : null}
    </div>
  )
}

const BOOKS = [
  { name: 'Payee book', id: '<13173,0>', text: 'You bind yourself as a payee here and pay here from your wallet.', tone: 'neutral' as const },
  { name: 'Live book', id: '<13172,0>', text: 'The payer agent’s real testnet payments run through this book.', tone: 'ok' as const },
]

export function BooksPage() {
  useDocumentTitle('Payee books · PayOnce')
  const loaded = useRun()
  const suppliers = loaded?.run.mandate?.approved_suppliers ?? []
  return (
    <div className="ovw" data-testid="books-page">
      <div className="bk-grid">
        {BOOKS.map((b) => (
          <section className="sx-card" key={b.id} aria-label={b.name}>
            <div className="sx-card__head"><h2>{b.name} <code>{b.id}</code></h2><Stamp text={b.name === 'Live book' ? 'Agent' : 'Testnet book'} tone={b.tone} size="sm" /></div>
            <p className="sx-muted">{b.text}</p>
          </section>
        ))}
      </div>
      <section className="sx-card" aria-labelledby="vl-h">
        <div className="sx-card__head"><h2 id="vl-h">Approved suppliers on the payer’s vendor list</h2><span className="sx-muted">from the agent run’s mandate</span></div>
        <ul className="bk-list">
          {suppliers.map((s) => <li key={s}><code title={s}>{midTruncate(s, 10, 6)}</code></li>)}
        </ul>
        <p className="sx-muted">Being on the vendor list is not enough: each invoice is still checked against the name on it. <Link className="sx-link" to="/#head-to-head">See the head-to-head</Link>.</p>
      </section>
    </div>
  )
}
