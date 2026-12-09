import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { API_BASE, timedFetch } from '../lib/api'
import { Link } from 'react-router-dom'
import { FEE_RATE_DATE, eurOfNrg } from '../lib/feeEur'
import { Magnetic, Rise } from './bits'
import { Mark } from './Nav'
import { formatDay, instanceUrl, type Snapshot } from './data'
import { goTo } from './scroll'

export type LiveFee = { ccd: number; nrg: number; sample: number; at: string } | null

export function faqItems(_s: Snapshot, live: LiveFee = null): { q: string; a: string }[] {
  const date = live ? formatDay(live.at) : null
  const fee = live ? live.ccd.toFixed(1) : null
  return [
    {
      q: 'Does PayOnce keep my money?',
      a: 'No. The payment goes straight to the registered payee in the same transaction, and the verifier checks that the registry holds nothing afterwards.',
    },
    {
      q: 'What if the money already went to the wrong account?',
      a: 'We stop the payment before it is sent. The contract does not keep funds to give back later: a payment goes straight to the payee in the same transaction. The controls are the name check, a cooling-off wait after the payee is bound, and void_payable, which cancels a reserved invoice before it is paid. After a payment has landed, getting it back is a matter for the payee and, if needed, the courts.',
    },
    {
      q: 'What decides Match or No match?',
      a: 'Code, not the language model. The agent checks that the receiving account belongs to the name on the invoice, and returns Match, Close match, No match, or Not possible. Other checks still run against the chain: approved seller, document hash, invoice status.',
    },
    {
      q: 'What if someone edits the invoice?',
      a: 'The SHA-256 of the document is stored on chain. A copy with one changed character hashes differently, the verifier check fails, and no payment is sent. The tamper test on the Proof page shows it with the real document.',
    },
    {
      q: 'Is any of this real money?',
      a: 'No. Everything runs on the Concordium testnet with test identities. CCD here is testnet CCD and EUDemo is a testnet token with no value. Receipts are not legal invoices or tax documents.',
    },
    {
      q: 'What does one payment cost?',
      a: fee
        ? `Read live from the chain on ${date}: the median of ${live?.sample} finalized sponsored payments is ${fee} testnet CCD (${live?.nrg.toLocaleString('en-US')} NRG, ${eurOfNrg(live?.nrg ?? 0)}), paid by PayOnce: the buyer sends only the invoice amount. The euro figure is Concordium's own price of energy (1 EUR per 50,000 NRG, the same on every Concordium network, ${FEE_RATE_DATE}); testnet CCD itself has no market value.`
        : 'Each transaction pays a network fee in testnet CCD. The live fee table for every step is at /api/fees and on the judges page.',
    },
  ]
}

export function Faq({ snapshot }: { snapshot: Snapshot }) {
  const [live, setLive] = useState<LiveFee>(null)
  useEffect(() => {
    let on = true
    timedFetch(`${API_BASE}/api/fees`, { headers: { accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      const st = d?.steps?.find((x: { step: string }) => x.step === 'pay_ccd')
      if (on && st && typeof st.ccd_testnet === 'number') setLive({ ccd: st.ccd_testnet, nrg: st.nrg, sample: st.sample, at: d.generated_at })
    }).catch(() => {})
    return () => { on = false }
  }, [])
  const items = faqItems(snapshot, live)
  return (
    <section className="po-faq po-section" id="faq" aria-label="Questions">
      <div className="po-wrap po-faq__grid">
        <Rise as="h2" text={'Questions a\nsceptic asks'} className="po-h2" />
        <div className="po-faq__list">
          {items.map((it) => (
            <details key={it.q} className="po-faq__item">
              <summary>
                <span>{it.q}</span>
                <i aria-hidden />
              </summary>
              <p>{it.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

/** Section 9: inset call to action that opens to full width as it arrives, then the footer. */
export function Closer() {
  const ref = useRef<HTMLElement>(null)
  const still = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 0.35'] })
  const clip = useTransform(scrollYProgress, [0, 1], ['inset(0% 5% round 40px)', 'inset(0% 0% round 0px)'])
  return (
    <>
      <section ref={ref} className="po-final" aria-label="Run it on a real invoice">
        <motion.div className="po-final__card" style={still ? undefined : { clipPath: clip }} data-dark>
          <div className="po-final__in">
            <Rise as="h2" text={'Check who it pays.\nThen pay once.'} className="po-final__h" />
            <p className="po-final__p">On Concordium testnet. Watch the agent check that the receiving account belongs to the name on the invoice, and pay once on a Match.</p>
            <div className="po-cta-row">
              <Magnetic>
                <Link to="/app/pay" className="po-btn po-btn--light">
                  Run it on a real invoice
                </Link>
              </Magnetic>
              <Link to="/for-judges" className="po-btn po-btn--ghost">
                Open the judges page
              </Link>
            </div>
          </div>
        </motion.div>
      </section>
    </>
  )
}

export function Footer({ snapshot }: { snapshot: Snapshot }) {
  const reg = snapshot.config?.registry
  return (
    <>
      <footer className="po-foot">
        <div className="po-wrap po-foot__grid">
          <div className="po-foot__brand">
            <a href="#top" onClick={(e) => goTo('#top') && e.preventDefault()} className="po-nav__brand" aria-label="PayOnce, top of page">
              <Mark />
              <span>PayOnce</span>
            </a>
            <p>
              Testnet pages use test identities and tokens (testnet CCD, and EUDemo, a testnet token with no value); the network switch opens
              PayOnce on Concordium’s live network. A receipt is not a legal invoice or a tax document. Nothing here is financial advice.
            </p>
          </div>
          <nav aria-label="Product">
            <h3>Product</h3>
            <ul>
              <li>
                <Link to="/app/pay">Run it on a real invoice</Link>
              </li>
              <li>
                <Link to="/app/proof/break">Try to fool it</Link>
              </li>
              <li>
                <Link to="/app/proof/quantum">Post-quantum signed records</Link>
              </li>
              <li>
                <Link to="/for-judges">For judges</Link>
              </li>
              <li>
                <a href="/llms.txt">For agents</a>
              </li>
              <li>
                <Link to="/app/agents/tools">Agent tools</Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Sources">
            <h3>Sources</h3>
            <ul>
              <li>
                <a href="https://github.com/mohamedwael201193/payonce" target="_blank" rel="noreferrer">
                  Source code
                </a>
              </li>
              {reg && (
                <li>
                  <a href={instanceUrl(reg.index, reg.subindex)} target="_blank" rel="noreferrer">
                    Registry on the explorer
                  </a>
                </li>
              )}
              <li>
                <a href="/landing/snapshot.json">Recorded snapshot (JSON)</a>
              </li>
            </ul>
          </nav>
        </div>
      </footer>
    </>
  )
}
