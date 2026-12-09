// /app/check: the S2 three-pane layout in the S1 light theme. Left: the payees and invoices from the payer agent's
// latest run (searchable). Middle: the selected one's verdict stamp, its animated checklist and "Check it live"
// (a fresh /api/check-payee read) with a preview of what the contract will do. Right: the thermal printer.
// Below: the guided path with your wallet (the existing wizard and the /claim company checklist).
import { VerdictNext } from '../landing/ClaimNudge'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { Search } from 'lucide-react'
import { useDocumentTitle } from '../app/hooks'
import { dashApi, type CheckPayee } from '../dash/contracts'
import { checksOf, headlineFor } from '../dash/DashPage'
import { midTruncate } from '../app/Address'
import { activityOf, useRun, stamp, type ActivityRow } from './shellData'
import { Stamp, ThermalPrinter, VerifyLink, type Tone } from './parts'
import { PreviewStep } from './PreviewStep'
import { useMarkJourney } from './journeyProgress'
import { useWallet } from '../wallet/WalletContext'
import { PREVIEW_EXAMPLES, DEMO_ACCOUNT } from './previewExamples'
import './shell-pages.css'

const FIXTURE: Record<string, string> = {
  unlisted_seller: 'Seller not on the vendor list',
  tampered_document: 'Invoice changed after it was registered',
  payee_change: '“Updated bank details”',
}

function verdictTone(v: CheckPayee['verdict']): Tone {
  return v === 'MATCH' ? 'ok' : v === 'CLOSE_MATCH' ? 'warn' : v === 'NO_MATCH' ? 'bad' : 'neutral'
}
const VERDICT_WORD: Record<CheckPayee['verdict'], string> = { MATCH: 'Match', CLOSE_MATCH: 'Close match', NO_MATCH: 'No match', UNVERIFIED: 'Not possible' }

function Checklist({ rows, keyId }: { rows: { ok: boolean; text: string; warn?: boolean; wait?: boolean; skip?: boolean; notice?: boolean }[]; keyId: string }) {
  const still = useReducedMotion()
  return (
    <ol className="ck" key={keyId} data-testid="check-list">
      {rows.map((r, i) => (
        <motion.li
          key={`${r.text}-${i}`}
          className={r.notice ? 'is-skip' : r.warn || r.wait ? 'is-warn' : r.skip ? 'is-skip' : r.ok ? 'is-ok' : 'is-bad'}
          initial={still ? false : { opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.12 + i * 0.09, duration: 0.35 }}
        >
          <motion.span className="ck__i" aria-hidden initial={still ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.2 + i * 0.09, type: 'spring', stiffness: 500, damping: 24 }}>
            {r.notice ? '–' : r.warn || r.wait ? '!' : r.skip ? '–' : r.ok ? '✓' : '✕'}
          </motion.span>
          <span>{r.text}</span>
        </motion.li>
      ))}
    </ol>
  )
}

function agentChecklist(r: ActivityRow) {
  return r.checks.map((c) => ({ ok: c.status === 'ok', warn: c.status === 'warn', text: c.label }))
}


function OwnPayeeForm() {
  const [payee, setPayee] = useState('')
  const [name, setName] = useState('')
  const [live, setLive] = useState<{ s: 'idle' | 'busy' | 'done' | 'error'; v?: CheckPayee; msg?: string }>({ s: 'idle' })
  const run = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!payee.trim() || !name.trim()) return
    setLive({ s: 'busy' })
    try {
      const v = await dashApi.checkPayee(DEMO_ACCOUNT, payee.trim(), name.trim())
      setLive({ s: 'done', v })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setLive({ s: 'error', msg: /429|busy|slow|503/i.test(msg) ? 'Concordium testnet is slow to answer for a moment. Try again.' : msg })
    }
  }
  return (
    <section id="own-payee" className="sx-card chk-own" aria-labelledby="own-h" data-testid="own-payee">
      <div className="sx-card__head">
        <h2 id="own-h">Check your own payee</h2>
        <span className="sx-muted">live on Concordium testnet</span>
      </div>
      <p className="sx-muted">The list above is from a recorded agent run. Use this form to check any account and invoice name live.</p>
      <form onSubmit={(e) => void run(e)} className="chk-own__form">
        <label>Account<input value={payee} onChange={(e) => setPayee(e.target.value)} spellCheck={false} placeholder="Concordium account" aria-label="Payee account" /></label>
        <label>Name on the invoice<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Company or person name" aria-label="Name on the invoice" /></label>
        <button type="submit" className="sx-cta" disabled={!payee.trim() || !name.trim() || live.s === 'busy'} data-testid="own-payee-submit">{live.s === 'busy' ? 'Checking…' : 'Check payee'}</button>
      </form>
      {live.s === 'done' && live.v ? (
        <div className="chk-own__out">
          <p className="chk-line" data-testid="own-payee-line">{headlineFor(live.v)}</p>
          <Checklist rows={checksOf(live.v)} keyId={live.v.verdict + (live.v.verified_name ?? '')} />
        </div>
      ) : null}
      {live.s === 'error' ? <p className="chk-err" role="alert">{live.msg} <button type="button" className="sx-link" onClick={() => void run()}>Retry</button></p> : null}
    </section>
  )
}

export function CheckPage() {
  useDocumentTitle('Check a payee · PayOnce')
  const loaded = useRun()
  const [params, setParams] = useSearchParams()
  const rows = useMemo(() => (loaded ? activityOf(loaded.run) : []), [loaded])
  const [q, setQ] = useState('')
  const selKey = params.get('item')
  const selected = rows.find((r) => r.key === selKey) ?? rows.find((r) => r.kind === 'paid') ?? rows[0]
  const filtered = rows.filter((r) => !q.trim() || `${r.name} ${r.subject}`.toLowerCase().includes(q.trim().toLowerCase()))
  const [live, setLive] = useState<{ s: 'idle' | 'busy' | 'done' | 'error'; v?: CheckPayee; msg?: string }>({ s: 'idle' })

  useEffect(() => { setLive({ s: 'idle' }) }, [selected?.key])

  const pick = (key: string) => {
    const next = new URLSearchParams(params)
    next.set('item', key)
    setParams(next)
  }

  const checkLive = async () => {
    if (!selected?.seller) return
    const payee = selected.payee ?? selected.seller
    setLive({ s: 'busy' })
    try {
      const v = await dashApi.checkPayee(selected.seller, payee, selected.name)
      setLive({ s: 'done', v })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setLive({ s: 'error', msg: /429|busy|slow|503/i.test(msg) ? 'Concordium testnet is slow to answer for a moment. Press Check it live again.' : msg })
    }
  }

  const tone: Tone = selected ? (selected.kind === 'paid' ? 'ok' : 'bad') : 'neutral'
  const stampText = selected ? (selected.kind === 'paid' ? 'Paid once' : 'Stopped') : ''
  const acct = useWallet().session?.account ?? null
  useMarkJourney('check', live.s === 'done' && !!live.v, acct)
  const rowsForList = live.s === 'done' && live.v ? checksOf(live.v) : selected ? agentChecklist(selected) : []

  return (
    <div className="chk" data-testid="check-page">
      <div className="chk-panes">
        <section className="sx-card chk-list" aria-labelledby="pl-h">
          <div className="sx-card__head"><h2 id="pl-h">Payees &amp; invoices</h2></div>
          <p className="chk-own-link"><a className="sx-cta sx-cta--ghost" href="#own-payee" data-testid="check-own-payee">Check your own payee</a></p>
          <label className="chk-search">
            <Search size={16} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search payees and invoices" />
          </label>
          <ul className="plist" role="listbox" aria-label="Payees and invoices from the agent’s run">
            {filtered.map((r) => (
              <li key={r.key}>
                <button type="button" role="option" aria-selected={selected?.key === r.key} className={`plist__item${selected?.key === r.key ? ' is-on' : ''}`} onClick={() => pick(r.key)} data-testid="payee-item">
                  <span className="plist__t"><b>{r.name}</b><small>{r.fixture ? FIXTURE[r.fixture] ?? r.subject : r.subject}</small></span>
                  <i className={`plist__dot is-${r.kind}`} aria-label={r.kind === 'paid' ? 'Paid once' : 'Stopped'} />
                </button>
              </li>
            ))}
            {!rows.length ? <li className="sx-muted">Loading the agent’s run…</li> : null}
          </ul>
          <p className="sx-muted chk-src">{loaded ? <>From the {loaded.source === 'live' ? 'latest' : 'recorded'} agent run, {stamp(loaded.run.finished_at ?? loaded.run.started_at)}.</> : null}</p>
        </section>

        <section className="sx-card chk-detail" aria-labelledby="pd-h" data-testid="payee-detail">
          {selected ? (
            <>
              <div className="sx-card__head">
                <h2 id="pd-h">{selected.name}</h2>
                <span className="sx-muted">{selected.subject}</span>
              </div>
              <div className="chk-stamp">
                {live.s === 'done' && live.v
                  ? <Stamp key={live.v.verdict + selected.key} text={VERDICT_WORD[live.v.verdict]} tone={verdictTone(live.v.verdict)} size="lg" />
                  : <Stamp key={selected.key} text={stampText} tone={tone} size="lg" />}
              </div>
              {live.s === 'done' && live.v ? <p className="chk-line" data-testid="live-line">{headlineFor(live.v)}</p> : selected.reason ? <p className="chk-line">{selected.reason}</p> : null}
              <VerdictNext verdict={live.v?.verdict} />
              <Checklist rows={rowsForList} keyId={`${selected.key}-${live.s}`} />
              <div className="chk-actions">
                {selected.seller ? (
                  <button type="button" className="sx-cta" onClick={() => void checkLive()} aria-busy={live.s === 'busy'} data-testid="check-live">
                    {live.s === 'busy' ? 'Checking live…' : live.s === 'done' ? 'Check it live again' : 'Check it live'}
                  </button>
                ) : null}
                {selected.href ? <Link className="sx-cta sx-cta--ghost" to={selected.href}>Open the receipt</Link> : null}
              </div>
              {live.s === 'error' ? <p className="chk-err" role="alert">{live.msg} <button type="button" className="sx-link" onClick={() => void checkLive()}>Retry</button></p> : null}
            </>
          ) : <p className="sx-muted">Loading…</p>}
        </section>

        <section className="chk-printer" aria-label="Receipt printer">
          {selected ? (
            <ThermalPrinter
              testid="check-printer"
              heading={selected.kind === 'paid' ? 'Paid once' : 'Stopped'}
              sub={`to ${selected.name}`}
              lines={[
                { k: 'Invoice', v: selected.payable ?? '—' },
                { k: 'Amount', v: selected.amount ?? '—' },
                { k: 'Payee', v: selected.payee ? midTruncate(selected.payee, 6, 4) : selected.seller ? midTruncate(selected.seller, 6, 4) : selected.name },
                { k: 'When', v: selected.at ? stamp(selected.at) : '—' },
              ]}
              stampText={stampText}
              stampTone={tone}
              action={selected.href ? <VerifyLink to={selected.href} /> : <Link className="sx-cta" to="/app/proof/agent">See the agent run</Link>}
            />
          ) : null}
        </section>
      </div>

      <section className="sx-card chk-guide" aria-labelledby="gp-h" data-testid="guided-path">
        <div className="sx-card__head">
          <h2 id="gp-h">Guided path, with your wallet</h2>
          <span className="sx-muted">about 3 minutes</span>
        </div>
        <ol className="gp">
          {[
            ['Connect a wallet', 'Concordium Wallet for Web 2.10+ or CryptoX.'],
            ['Prove your name', 'A person, or a company with Test IDP (Business).'],
            ['Become a payee', 'Sign once into the payee book. 0 CCD, PayOnce pays the fee.'],
            ['Get paid', 'Send an invoice to the payer agent. It checks your name, then pays once.'],
            ['Your turn to pay', 'Check a payee, preview what the contract will do, then pay.'],
          ].map(([t, s], i) => (
            <li key={t}><span className="gp__n" aria-hidden>{i + 1}</span><span><b>{t}</b><small>{s}</small></span></li>
          ))}
        </ol>
        <div className="chk-actions">
          <Link className="sx-cta" to="/app/guide?flow=1" data-testid="start-guided">Start the guided path</Link>
          <Link className="sx-cta sx-cta--ghost" to="/app/guide?claim=1" data-testid="company-checklist">Company checklist (Test IDP Business)</Link>
        </div>
      </section>
      <OwnPayeeForm />
      <PreviewStep
        seller={DEMO_ACCOUNT}
        payee={DEMO_ACCOUNT}
        name={'PayOnce Labs'}
        examples={PREVIEW_EXAMPLES}
      />
    </div>
  )
}
