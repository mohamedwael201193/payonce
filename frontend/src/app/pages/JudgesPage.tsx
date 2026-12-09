// For judges, inside the app shell. Everything here can be checked without
// us: contracts and transactions on the explorer, and a keyless verifier
// command. Recorded transactions are labelled recorded; build status is
// read live from /api/config. No test count is typed here: the suites are
// listed as commands to run.
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import { BANNED_WORDS, GLOSSARY, buildStatusString, buildStatusText, coSignerRunsAsSentence, reservationDefinition } from '../../lib/copy'
import { EXPLORER_INSTANCE } from '../../lib/tokens'
import { useConfig, usePayable } from '../../hooks/useApi'
import { ccdPayFeeSentence, recordedLabel } from '../fees'
import { FeeEurSource } from '../FeeNote'
import { PAID_INVOICE_FEE_TEXT } from '../../lib/feeEur'
import { useDocumentTitle } from '../hooks'
import { verifierCommand } from '../verifier'
import { Card, CopyButton, ExplorerTx, KeyValue, PageHeader, Skeleton, useExplorerBase } from '../ui'
import type { ReactNode } from 'react'
import { Address } from '../Address'
import { AgentBadges, OwnerProofPanel } from '../AgentIdentity'
import { AGENTS } from '../identity'
import { HoldPreview } from '../../dash/DashPage'
import '../../dash/dash.css'
import { BreakItLive, MODULE_REF } from '../BreakItLive'
import { RunItLive } from '../ProofScoreboard'
import { NumbersReconcile } from '../NumbersReconcile'
import { walletApi } from '../../wallet/api'
import baselines from '../../landing/baselines.json'
import { HeadToHead } from '../../landing/HeadToHead'
import './judges.css'

const SAMPLE_TXS: Array<{ label: string; hash: string }> = [
  { label: 'CCD, payable 10 registered', hash: 'e36da695159bfb809d96b732c9d056cead0ccf357e4a2a763ccc801625b606f9' },
  { label: 'CCD, payable 10 paid', hash: '7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197' },
  { label: 'CCD, second payment refused (-5)', hash: '7d37ec8e82fdc02192ffa3d14f794174fbf8ceee849f5bdb28b107b84199dd72' },
  { label: 'CCD, wrong amount refused (-6)', hash: '925993da7905ddee5f74d0a133d20299d4fbb010c9998acb11e558d5cdf704f2' },
  { label: 'CCD, unknown id refused (-3)', hash: '780bd33bc5a6af120b06242d5be8a43792e1b54bd3fa701031ab09d5a47613e3' },
  { label: 'EUDemo, payable 11 registered', hash: '129f8943fd5c8a08241fe608899792acde712fe1ae3d9ee1d0eb067d2a790851' },
  { label: 'EUDemo, reserve by the payer', hash: 'a36aa1e0d2ea71a4702075cd0d94752fac7f088dfb52d4038322b7e617180f0d' },
  { label: 'EUDemo, policy-gated transfer', hash: '690c5e2beebd25554b81e18d014aa81c7adde3f35bff505fe0615efe536d2214' },
  { label: 'EUDemo, confirm by the reserving payer', hash: 'adf55f61c1345d14f05c6c0ee59b996dae8aaef06213e485a17cfb96376100c2' },
  { label: 'EUDemo, confirm by the wrong account refused (-17)', hash: '7ded67fd78341574bb64b68adf21197ccad3ba1cd88f6ce1edcf55db94bdcc37' },
  { label: 'EUDemo, reserve by the wrong payer refused (-21)', hash: '00f6cbd5271fd233861b4704c1a98c5d5fb3b308e8a5d35a1803af11758bed2e' },
  { label: 'EUDemo, register without expected payer refused (-22)', hash: 'ac9eab3c75fbfc5604a2b2173c2c2d85b6496d842bec8320c4f76c1c8fecd543' },
]

const CONSENT_TXS: Array<{ label: string; hash: string }> = [
  { label: 'Consent VRA, payable 2000 (2.00 EUDemo)', hash: '6edb6e5497d5bf1aed822ac67fc7cca17aa9f16aef9b0be12e372b30a77f3849' },
  { label: 'Consent VRA, payable 2001 (2.00 EUDemo)', hash: '03daeba1a57daca2df7bf5c8faa094a9ce7a921a316a0d2ca3a2212ac4e754fc' },
  { label: 'Consent VAA, payable 2001 (approved)', hash: 'df08af0f81f8902527c9a14f18b655a73196be9bd3c1a87ee2c0945c1c28ecf5' },
  { label: 'Payment of payable 2001', hash: '759f3a5e5035167a016bb8f974121dce297b35d9a35ef6d7a1b2e324e05de89f' },
  { label: 'Receipt anchor of payable 2001', hash: '0650d654328d423c3ae53d26afcb9258fc21ac8f23d83aaac5bbc64313324294' },
]

const KNOWN_LIMITS = [
  'Only the CCD route moves money inside the contract’s own transaction. The EUDemo route depends on the policy gate’s decision and on the node’s 2-of-3 rule. The verifier re-reads the PLT transfer (payee, amount, memo) from the chain.',
  'Strict vendor-list mode is on by default. The vendor list is on chain, and an unlisted seller is refused on both rails. EUDemo: the policy gate refuses it and so does the chain (-19: reserve_plt always needs an approval row). CCD: the buyer’s on-chain strict flag (set_strict) is now on, so the contract reverts a payment to an unlisted seller with -19 (recorded: revert tx e8e3d588…88b5), and the API also refuses before it signs. You can see the policy gate’s rule on Break it.',
  'On the EUDemo route the seller names the expected payer at registration, and only the reserving payer can confirm: a confirm from any other account reverts (-17). The verifier re-reads the PLT transfer (payee, amount, memo) from the chain.',
  'Race: the policy gate approves only while at least 60 s of the reservation remain, and binds the transfer’s header expiry to the reservation expiry minus 60 s.',
  'Seller identity: the sellers and the payer hold Active agent tokens on the official registry <12802,0>, and the seller token is cross-checked by the contract at registration and at payment. The accountable human is a testnet identity: the owner of seller 1 has a published 18+ and EU proof from the testnet identity provider, with test attribute values. Seller 2 is identified by its registry badge.',
  'Keys are loaded in-process on the API host only (testnet). The policy gate decides inside this API server.',
  'The buyer agent signs payments for both sellers; each seller signs only its own invoice registrations. The buyer agent refills its testnet fees from a treasury account when it runs low, and says so while it does.',
  'Refused transactions still cost a fee. Fees vary per transaction. These are testnet fees, not mainnet estimates.',
  'Each payable carries its own due date on chain; a payment after it is refused by the contract.',
  'Concordium testnet. EUDemo is a testnet token. Invoices are lab documents.',
  'Age proof is a separate flow. Payments of 1 CCD or 1.00 EUDemo and up refuse until the owner approves a hash-bound question (the consent anchor), and the age proof uses PayOnce\'s separate scoped prover for Concordium\'s Verify and Access proofs (it holds only the dob and nationality openings).',
]

/** Open sections lead (Break it, Re-check); everything else is a collapsed row that opens in place. */
function Section({ id, title, children, fold = false, hint }: { id: string; title: string; children: ReactNode; fold?: boolean; hint?: string }) {
  if (fold) {
    return (
      <details className="po-card jg-fold" data-section={id} id={`${id}-fold`}>
        <summary>
          <span className="jg-fold__t"><h3 id={id}>{title}</h3>{hint ? <small>{hint}</small> : null}</span>
          <span className="jg-fold__chev" aria-hidden />
        </summary>
        <div className="jg-fold__body">{children}</div>
      </details>
    )
  }
  return (
    <Card aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-2xl font-medium tracking-[-0.01em] text-po-ink">
        {title}
      </h2>
      {children}
    </Card>
  )
}

function Group({ id, title, lead, children }: { id: string; title: string; lead: string; children: ReactNode }) {
  return (
    <section className="jg-group" aria-labelledby={`${id}-h`} id={id}>
      <div className="jg-group__head">
        <h2 id={`${id}-h`}>{title}</h2>
        <p>{lead}</p>
      </div>
      <div className="jg-group__list">{children}</div>
    </section>
  )
}

const TABS: [string, string][] = [
  ['break-it', 'Break it'],
  ['recheck', 'Re-check'],
  ['built', 'How it is built'],
  ['evidence', 'Evidence'],
  ['limits', 'Words we use'],
]

/** Sticky anchor tabs. A tab that points into a collapsed row opens it. */
function JudgeTabs() {
  return (
    <nav className="jg-tabs" aria-label="On this page" data-testid="judges-tabs">
      {TABS.map(([id, label]) => (
        <a key={id} href={`#${id}`} onClick={(e) => {
          const el = document.getElementById(id)
          if (!el) return
          e.preventDefault()
          const d = el.closest('details') ?? (el.tagName === 'DETAILS' ? el : null)
          if (d) (d as HTMLDetailsElement).open = true
          el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
        }}>{label}</a>
      ))}
    </nav>
  )
}

/** The key numbers first, each one read live or linked to where it can be checked. */
function JudgeSummary() {
  const q = useQuery({ queryKey: ['proof-attacks'], queryFn: () => walletApi<{ passed: number; total: number; generated_at: string }>('/api/proof/attacks'), staleTime: 300_000, retry: 1 })
  const s = baselines.score
  const tiles = [
    { k: 'Dry-run catalogue, refused', v: q.data ? `${q.data.passed}/${q.data.total}` : null, sub: 'Every attack re-run on the real contract and the production code. The anchored on-chain set is on Try to fool it.', href: '#break-it' },
    { k: 'Scenarios right vs baselines', v: `${s.payonce.scenarios_correct}/${s.payonce.scenarios}`, sub: `naive agent ${s.naive.scenarios_correct}/12, wallet binding ${s.wallet_binding.scenarios_correct}/12, ${baselines.repeats} executed decisions each`, href: '/#baselines' },
    { k: 'Contract module', v: 'Verified', sub: `Source verified on CCDExplorer, module ${MODULE_REF.slice(0, 8)}…`, href: `https://ccdexplorer.io/testnet/module/${MODULE_REF}` },
    { k: 'Post-quantum record', v: '2 sigs', sub: 'ML-DSA-65 and SLH-DSA on each payment record, checked in your browser', href: '/app/proof/quantum' },
    { k: 'History Witness', v: 'RFC 6962', sub: 'Hourly post-quantum signed roots over every record, with the Concordium block, anchored. Try to rewrite history.', href: '/app/proof/history' },
  ]
  return (
    <div className="jg-summary" data-testid="judges-summary">
      <ul>
        {tiles.map((t) => (
          <li key={t.k}>
            <small>{t.k}</small>
            <b>{t.v ?? <i className="jg-skel" role="status" aria-label="Loading the live count" />}</b>
            <span>{t.sub}</span>
            {t.href.startsWith('http') ? <a href={t.href} target="_blank" rel="noreferrer">Check it</a> : t.href.startsWith('#') ? <a href={t.href}>Check it</a> : <Link to={t.href}>Check it</Link>}
          </li>
        ))}
      </ul>
    </div>
  )
}

type FeeFlow = { nrg: number; eur: number; note: string }
type FeesBody = { totals?: { ccd_payment_with_anchor?: FeeFlow; eudemo_payment_with_anchor?: FeeFlow; eudemo_payment_with_anchor_and_consent?: FeeFlow } }

/** The three fee rows, read from GET /api/fees (measured NRG at the chain's EUR peg). */
function FeeRows() {
  const q = useQuery({ queryKey: ['fees'], queryFn: () => walletApi<FeesBody>('/api/fees'), staleTime: 300_000, retry: 1 })
  const t = q.data?.totals
  const eur = (f?: FeeFlow) => (f ? `€${f.eur.toFixed(4)} (${f.nrg.toLocaleString('en-US')} NRG)` : q.isError ? 'see /api/fees' : '…')
  const rows: Array<[string, string, string]> = [
    ['CCD payment', 'register, pay, receipt anchor (3)', eur(t?.ccd_payment_with_anchor)],
    ['EUDemo payment', 'register, reserve, transfer, confirm, receipt anchor (5)', eur(t?.eudemo_payment_with_anchor)],
    ['EUDemo, at or above the ask-me threshold', 'the 5 above, plus consent VRA and VAA (7)', eur(t?.eudemo_payment_with_anchor_and_consent)],
  ]
  return (
    <>
      {rows.map(([flow, txs, cost]) => (
        <tr key={flow} className="border-b border-po-line">
          <td className="py-2 pr-4">{flow}</td>
          <td className="py-2 pr-4">{txs}</td>
          <td className="py-2">{cost}</td>
        </tr>
      ))}
    </>
  )
}

/** "N agents hold a token…": the PayOnce agents plus every listed open seller, from GET /api/open/sellers. */
function AgentCount() {
  const q = useQuery({ queryKey: ['open-sellers'], queryFn: () => walletApi<{ sellers: Array<{ agent_token: number }> }>('/api/open/sellers'), staleTime: 300_000, retry: 1 })
  const words = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']
  const open = (q.data?.sellers ?? []).filter((o) => !AGENTS.some((a) => a.token === o.agent_token)).length
  const n = AGENTS.length + open
  return <>{words[n] ?? n} agents hold a token on the official Concordium agent registry.</>
}

function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="rounded-[10px] border border-po-line bg-po-paper px-4">
      <summary className="flex min-h-[48px] cursor-pointer items-center font-medium text-po-ink">{title}</summary>
      <div className="flex flex-col gap-3 pb-4 text-[15px] text-po-grey">{children}</div>
    </details>
  )
}

/** Visible link text: the short hash plus the same words every other tx link uses. */
const shortTxLabel = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)} · View on CCDExplorer`

export function JudgesPage() {
  useDocumentTitle('For judges - PayOnce')
  const config = useConfig()
  const explorer = useExplorerBase()
  const files = useQuery({ queryKey: ['judge-files'], queryFn: api.getJudgeFiles, retry: 1 })
  const build = config.data?.build
  const instBase = config.data?.explorer.instance ?? EXPLORER_INSTANCE
  const reg = config.data?.registry
  const official = config.data?.cis8004_test_instance
  // The recorded run's date is the chain's own: payable 11 was paid in that run, and the registry says when.
  const runPayable = usePayable(11, config.data?.sellers?.[0]?.seller)
  const runDate = runPayable.data?.status.kind === 'paid' ? runPayable.data.status.paid_at : null

  const sampleCmd = verifierCommand({
    payableId: 10,
    txHash: '7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197',
    docPath: '../backend/test/invoices/invoice-010-v2-ccd.txt',
  })
  const sampleCmd2 = verifierCommand({
    payableId: 11,
    txHash: '690c5e2beebd25554b81e18d014aa81c7adde3f35bff505fe0615efe536d2214',
    docPath: '../backend/test/invoices/invoice-011-v2-eudemo.txt',
    reserveTx: 'a36aa1e0d2ea71a4702075cd0d94752fac7f088dfb52d4038322b7e617180f0d',
    confirmTx: 'adf55f61c1345d14f05c6c0ee59b996dae8aaef06213e485a17cfb96376100c2',
  })
  const setup = 'cd api && npm install\ncd ../backend && npm install\ncd ../api'
  const commands = `${setup}\n${sampleCmd}\n${sampleCmd2}`
  const DEVMO = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue'
  const recheck = [
    '# No clone needed: re-check a real payment and a payee binding against Concordium',
    'npx -y payonce-pq-verify@0.5.4 receipt --tx 15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc   # 11/11',
    `npx -y payonce-pq-verify@0.5.4 binding ${DEVMO}   # 6/6`,
    '# In a clone: every public claim, live, in about 30 seconds',
    'node tools/census/check-live.mjs   # all PASS',
    `node api/scripts/verify-xchain.mjs ${DEVMO} evm   # cross-chain binding, 4/4`,
  ].join('\n')

  const onChain = (
    <>
        {config.isLoading ? (
          <Skeleton className="h-[160px] w-full" />
        ) : (
          <dl className="divide-y divide-po-line">
            <KeyValue label="Payable registry">
              {reg ? (
                <a href={`${instBase}${reg.index}/${reg.subindex}`} target="_blank" rel="noreferrer" className="font-medium text-po-accent-ink underline decoration-po-line-strong">
                  &lt;{reg.index},{reg.subindex}&gt; on the explorer
                </a>
              ) : (
                'Not loaded. The API did not answer.'
              )}
            </KeyValue>
            <KeyValue label="Module reference">
              {reg?.module_ref ? <Address value={reg.module_ref} kind="hash" label="module reference" expandable /> : 'Not loaded.'}
            </KeyValue>
            <KeyValue label="Official CIS-8004 registry">
              {official ? (
                <>
                  <a href={`${instBase}${official.index}/${official.subindex}`} target="_blank" rel="noreferrer" className="font-medium text-po-accent-ink underline decoration-po-line-strong">
                    &lt;{official.index},{official.subindex}&gt; on the explorer
                  </a>
                  . The seller agent tokens are registered there and cross-checked by the contract at registration and at payment.
                </>
              ) : (
                'Not loaded.'
              )}
            </KeyValue>
            <KeyValue label="Module deploy transaction">
              <ExplorerTx hash="edb6d1af6166f3e17fe4623c1af85d41bc2020b09d8773a380be8e018dc6e5f3" base={explorer} label={shortTxLabel("edb6d1af6166f3e17fe4623c1af85d41bc2020b09d8773a380be8e018dc6e5f3")} />
            </KeyValue>
            <KeyValue label="Init transaction">
              <ExplorerTx hash="50d007af74c64a20d280afff20276c49e379188c764564a43695cbce2370ee50" base={explorer} label={shortTxLabel("50d007af74c64a20d280afff20276c49e379188c764564a43695cbce2370ee50")} />
            </KeyValue>
            <KeyValue label="What the badge proves">
              A verified human stands behind this agent. Spending is gated by the on-chain mandate, not by the badge. The badge proves accountability only, never spending permission, code quality, or reputation.
            </KeyValue>
          </dl>
        )}
    </>
  )

  const buildStatus = (
    <>
        <dl className="divide-y divide-po-line">
          <KeyValue label="Vendor list enforced by the policy gate">
            {buildStatusText(config.isLoading, config.isError, build?.vendor_list_enforced_by_co_signer)}
          </KeyValue>
          <KeyValue label="Named payer on invoice">{buildStatusText(config.isLoading, config.isError, build?.named_payer_on_invoice)}</KeyValue>
          <KeyValue label="Confirm by">{buildStatusString(config.isLoading, config.isError, build?.confirm_by)}</KeyValue>
          <KeyValue label="Transaction expiry bounded by the reservation">
            {buildStatusText(config.isLoading, config.isError, build?.header_expiry_bound)}
          </KeyValue>
          <KeyValue label="Policy gate runs as">{coSignerRunsAsSentence()}</KeyValue>
        </dl>
    </>
  )

  const testsBlock = (
    <>
        <p className="text-[15px] text-po-grey">No count is printed here, because a printed count goes stale. Each suite prints its own.</p>
        <pre className="overflow-x-auto rounded-[10px] bg-po-ink p-4 font-mono text-[13px] leading-relaxed text-po-paper">{`cd frontend && npm test
cd api && npm run test:unit
cd backend && node --test test/*.test.mjs
node --test contracts/cosigner/test/decide.test.mjs
cd contracts/payable_registry_v3 && cargo concordium test`}</pre>
    </>
  )

  const filesBlock = (
    <>
        {files.isError ? (
          <p className="text-[15px] text-po-grey">The file list is not reachable right now.</p>
        ) : files.data ? (
          <ul className="divide-y divide-po-line">
            {files.data.map((f) => (
              <li key={f.name} className="py-2">
                <a href={f.url} className="font-medium text-po-accent-ink underline decoration-po-line-strong">
                  {f.name}
                </a>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-po-ink">SHA-256 <Address value={f.sha256} kind="hash" label={`${f.name} SHA-256`} explorer={false} /></p>
              </li>
            ))}
          </ul>
        ) : (
          <Skeleton className="h-[80px] w-full" />
        )}
    </>
  )

  return (
    <div className="flex flex-col gap-6 jg">
      <PageHeader
        title="For judges"
        lead="Everything here can be checked without us: the live attack runner, a keyless verifier you run yourself, and the explorer. No keys, no .env, read-only."
      />
      <JudgeSummary />
      <JudgeTabs />

      <HeadToHead compact />
      <Section id="break-it" title="Try to break it: no wallet, live answers">
        <p className="text-[15px] text-po-grey">Every attack below runs against the live system each time you press the button. Contract attacks are the exact transactions an attacker would send, executed by a Concordium node as dry runs on contract v3. Payee-check, agent and PQ Bridge attacks run the production code. You see the real refusal code from the chain.</p>
        <BreakItLive />
      </Section>

      <Section id="run-live" title="Run it live: one real sponsored testnet payment">
        <p className="text-[15px] text-po-grey">One press makes a real 0.01 CCD testnet payment by our agent, fee paid by our sponsor. Both parties are PayOnce-operated test accounts, so a run never counts as an outside user. Your browser then re-derives the receipt from chain data. Each press shows the newest run.</p>
        <RunItLive />
      </Section>

      <Section id="recheck" title="Re-check the chain with one command" fold hint="Two npx commands, no clone and no account">
        <p className="text-[15px] text-po-grey">Nothing here needs our server to be honest. The two npx commands need no clone and no account: they re-hash the records, verify the post-quantum signatures, and read the blocks back from Concordium.</p>
        <pre className="overflow-x-auto rounded-[10px] bg-po-ink p-4 font-mono text-[13px] leading-relaxed text-po-paper" data-testid="judges-recheck">{recheck}</pre>
        <div className="mt-2">
          <CopyButton value={recheck} label="re-check commands" />
        </div>
      </Section>

      <Group id="built" title="How it is built" lead="Who runs what, which key is where, and what the chain enforces on its own. Open any row.">
      <Section id="identity" title="Who is behind the agents" fold hint="Registry badges, checked from your browser">
        <p className="text-[15px] text-po-grey">
          <AgentCount /> Press Check badge: the answer comes from the registry&apos;s own endpoint, called from your browser, and the words Verified by Concordium appear only when it returns badge_valid true.
        </p>
        <AgentBadges />
        <h3 className="mt-2 text-lg font-semibold text-po-ink">The accountable human</h3>
        <OwnerProofPanel />
      </Section>

      <Section id="outside-user" title="Outside: 1 user, 1 agent" fold hint="own wallet: claimed, paid, was paid">
        <p className="text-[15px] text-po-grey" data-testid="outside-user">
          A person outside the team used the live site from their own Concordium wallet on 3 Dec 2026. The name shown on chain is the testnet identity-provider default. Counted in <code className="po-code">/api/stats</code> as <code className="po-code">headline.outside_users</code>.
        </p>
        <ul className="mt-2 flex flex-col gap-1 text-[15px] text-po-ink [overflow-wrap:anywhere]">
          <li>Account <a className="underline" href="https://ccdexplorer.io/testnet/account/4YxsSQCc2z27UJaaBDSM8Vc4JyeU7NEk3XnYdXWRvQaCrw8QZk" target="_blank" rel="noreferrer">4YxsSQ…QZk</a></li>
          <li>Claimed a payee name and signed the binding: <a className="underline" href="https://ccdexplorer.io/testnet/transaction/8d863161daa763f3e14840729a9e9502119c2d4bab9d1bec98f871ee2d4976b5" target="_blank" rel="noreferrer">accept_payee 8d863161…</a></li>
          <li>Received 1 CCD: <a className="underline" href="https://ccdexplorer.io/testnet/transaction/2c70c7e96b563cad528bd1d8e565e84f901ad4260b4454754d5c393fe47cfdcc" target="_blank" rel="noreferrer">2c70c7e9…</a></li>
          <li>Paid 1 CCD: <a className="underline" href="https://ccdexplorer.io/testnet/transaction/99336fc96b934983abf98de70795652802447ccdc384b4e83395846a22e29b21" target="_blank" rel="noreferrer">99336fc9…</a></li>
        </ul>
        <p className="mt-3 text-[15px] text-po-grey" data-testid="outside-agent">
          Outside agent #1, external project: a separate project's own wallet <a className="underline" href="https://ccdexplorer.io/testnet/account/46FcpKjf1LFJb3NSiGVZLiPGbic1U9Pztp1bBs2UfcdfJiMCXZ" target="_blank" rel="noreferrer">46FcpK…CXZ</a> paid the PayOnce seller 0.01 CCD on 5 Dec 2026 (counted as <code className="po-code">headline.outside_agents</code>): <a className="underline" href="https://ccdexplorer.io/testnet/transaction/837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4" target="_blank" rel="noreferrer">837c6e49…</a>. Also counted.
        </p>
      </Section>

      <Section id="x402" title="x402 settle on a receipt" fold hint="settled and verified from the chain">
        <p className="text-[15px] text-po-grey">
          One invoice was paid by x402 through the hosted Concordium facilitator, then verified from the chain: the registry row, the badge and the transfer are re-read from the node.
        </p>
        <div>
          <Link to="/app/agents/x402" className="po-btn po-btn-secondary po-btn-sm">
            Open the x402 receipt
          </Link>
        </div>
      </Section>

      <Section id="reviews" title="Security reviews and a live paid x402 check" fold hint="Findings log, and one paid check_payee with its transaction">
        <ul className="flex flex-col gap-2 text-[15px]" data-testid="judges-reviews">
          <li><a className="underline" href="https://github.com/mohamedwael201193/payonce/blob/main/SECURITY_REVIEWS.md" target="_blank" rel="noreferrer">SECURITY_REVIEWS.md</a>: internal security reviews, each finding with its fix, test and commit.</li>
          <li><a className="underline" href="https://github.com/mohamedwael201193/payonce/blob/main/docs/proof/X402_PAID_CHECK.md" target="_blank" rel="noreferrer">docs/proof/X402_PAID_CHECK.md</a>: one live paid x402 <code>check_payee</code>, settled on Concordium testnet (<a className="underline" href="https://ccdexplorer.io/testnet/transaction/d7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61" target="_blank" rel="noreferrer">tx d7899b4f…0b61</a>).</li>
        </ul>
      </Section>

      <Section id="trust" title="Trust model: who runs what, which key is where" fold hint="Who runs what, which key is where">
        <dl className="divide-y divide-po-line" data-testid="trust-model">
          <KeyValue label="Who runs it">The PayOnce team runs the API (a Render service) and the site (Vercel).</KeyValue>
          <KeyValue label="Keys">
            Keys are loaded in-process on the API host only, for the seller 1 owner, seller 2, the buyer agent (which signs payments for both sellers) and the fee sponsor. They are never in the repo, the site or a response; the CI secret scan checks the tree and the history.
          </KeyValue>
          <KeyValue label="The policy gate">
            {coSignerRunsAsSentence()} The co-signer public key is at <code className="po-code">/api/cosign/key</code>; every approval is at <code className="po-code">/api/cosign/approval/:id</code> and checked by <code className="po-code">POST /api/cosign/verify</code>.
          </KeyValue>
          <KeyValue label="Vendor list">
            Strict mode is on by default: an unlisted seller is refused on both rails, by the chain on both (-19). The buyer's on-chain strict flag was switched on (testnet tx 0076d6f9…48d9), and the API also refuses before signing. A real unlisted-seller payment reverted with -19 (tx e8e3d588…88b5) and a payment to a listed seller still succeeded (tx adfc7de2…bc23).
          </KeyValue>
          <KeyValue label="What the chain enforces alone">
            Pay once, only to the payee on chain, and only the exact amount (CCD rail, inside the contract&apos;s own transaction). Contract refusals carry a code (-5, -6, -19 and so on). The policy gate and API refusals do not: they are our policy, labelled as such.
          </KeyValue>
          <KeyValue label="Path to production">
            Separate identities per role, a policy gate on its own host with its own key, and a company identity for the seller.
          </KeyValue>
        </dl>
      </Section>

      <Section id="hold" title="The new-payee hold" fold hint="90 s on testnet, 24 h or more in production">
        <p className="text-[15px] text-po-grey">
          A newly bound payee waits before any agent pays it, so a hijacked or mistaken binding can be cancelled first (90 seconds on this testnet book; 24 hours or more in production). The preview below is a live preview: its ring counts down in your browser, and nothing is waiting on chain. On the live dashboard the same checks are amber while the hold runs, and a &ldquo;why?&rdquo; expander sits next to them.
        </p>
        <HoldPreview />
      </Section>

      <Section id="on-chain-anchor" title="What is on chain" fold hint="Registry, module, deploy and init transactions">
        {onChain}
      </Section>
      </Group>

      <Group id="evidence" title="Evidence" lead="Commands, transactions, live build flags and downloads. Every link opens the testnet explorer or a file with its SHA-256.">
      <Section id="numbers" title="Every number, reconciled" fold hint="Attacks, anchored run and chain refusals: one label each, read live">
        <NumbersReconcile />
      </Section>
      <Section id="verify-it" title="Verify one payment yourself" fold hint="ALL CHECKS PASS, live">
        <p className="text-[15px] text-po-grey">
          The verifier is read-only. It re-reads the registry, the badge and the transfer from the chain. Without{' '}
          <code className="po-code">--doc</code> the document check is reported as not run, not as a failure.
        </p>
        <pre className="overflow-x-auto rounded-[10px] bg-po-ink p-4 font-mono text-[13px] leading-relaxed text-po-paper" data-testid="judges-commands">
          {commands}
        </pre>
        <div>
          <CopyButton value={commands} label="commands" />
        </div>
        <p className="text-[15px] text-po-grey">
          Expected output: <code className="po-code">ALL CHECKS PASS (10/10)</code> for payable 10 and{' '}
          <code className="po-code">ALL CHECKS PASS (14/14)</code> for payable 11, which also reads its reservation and confirm transactions. {recordedLabel(runDate)}. Its receipt page (<Link to="/app/receipt/11" className="underline">/app/receipt/11</Link>) shows the receipt verifier&apos;s own count, live, with every check listed.
        </p>
        <p className="text-[15px] text-po-grey">
          To check a payment from this app, open its receipt: it prints the same command with that payment&apos;s hash.{' '}
          <Link to="/app/receipt/11" className="font-medium text-po-accent-ink underline decoration-po-line-strong">
            Open the receipt
          </Link>
        </p>
      </Section>


      <Section id="sample-txs" title="Sample transactions" fold hint="12 recorded transactions, refusals included">
        <p className="text-[15px] text-po-grey">{recordedLabel(runDate)}. Every link opens the testnet explorer.</p>
        <ul className="divide-y divide-po-line">
          {SAMPLE_TXS.map((t) => (
            <li key={t.hash} className="grid gap-1 py-2 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4">
              <span className="text-[15px] text-po-ink">{t.label}</span>
              <ExplorerTx hash={t.hash} base={explorer} label={shortTxLabel(t.hash)} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="build-status-anchor" title="Build status, read live" fold hint="Read from /api/config now">
        {buildStatus}
      </Section>
      <Section id="tests" title="Run the tests yourself" fold hint="Each suite prints its own count">
        {testsBlock}
      </Section>
      <Section id="files" title="Downloads" fold hint="Files with their SHA-256">
        {filesBlock}
      </Section>
      </Group>

      <Group id="limits" title="Words we use" lead="What is not claimed, what costs what, and the words we avoid.">
      <Section id="more" title="Consent, fees and the road to production" fold hint="Consent anchor, fees per payment, path to production">
        <Fold title="Verify and Pay, and the consent anchor">
          <p>
            Verify and Pay is Concordium&apos;s name for the flow: verify first, then pay once. The two checks are (1) verify the seller and the invoice, which the verifier does by re-reading the registry, the badge, and the document from the chain, and (2) pay exactly once, to the account the supplier put on the payable.
          </p>
          <p>
            A payment at or above 1 CCD or 1.00 EUDemo refuses until the owner approves a hash-bound question. The approval is anchored on chain as a VRA and VAA registerData pair, and the receipt check verifies the anchor exists and matches. It is one-time use and expires after 5 minutes. Live anchors:
          </p>
          <ul className="divide-y divide-po-line">
            {CONSENT_TXS.map((t) => (
              <li key={t.hash} className="grid gap-1 py-2 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4">
                <span className="text-po-ink">{t.label}</span>
                <ExplorerTx hash={t.hash} base={explorer} label={shortTxLabel(t.hash)} />
              </li>
            ))}
          </ul>
        </Fold>
        <Fold title="Fee table">
          <p>
            Concordium prices energy in euros: 1 EUR per 50,000 NRG. A plain transfer (about 500 NRG) costs about €0.01; a paid invoice&apos;s sponsored payment (about 2,518 NRG) costs {PAID_INVOICE_FEE_TEXT}. {ccdPayFeeSentence()}</p>
          <FeeEurSource />
          <p>
          </p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-po-line text-po-grey">
                <th className="py-2 pr-4 font-medium">Flow</th>
                <th className="py-2 pr-4 font-medium">Transactions counted</th>
                <th className="py-2 font-medium">At the peg</th>
              </tr>
            </thead>
            <tbody>
              <FeeRows />
            </tbody>
          </table>
        </Fold>
        <Fold title="Path to production">
          <p>
            Euro rail: simple locks land January 2027 and enhanced locks March 2027. Until then, our mandate contract is the on-chain version of the same controls: recipients are the merchant allow-list, the token is EUDemo, and expiry is the order window.
          </p>
          <p>
            What we use on testnet: the owner&apos;s recovery key stays in the user&apos;s own wallet, never on the server, and the agent holds only a zero-knowledge proof, never the identity itself. What we do not use: DFNS wallet-as-a-service and Tether&apos;s WDK branded wallet. Neither is integrated.
          </p>
          <p>
            Concordium&apos;s own chain was covered by a CertiK gray-box audit, December 2025 to May 2026: 13 findings, 2 critical, all availability-related. That audit is of the chain, not of PayOnce.
          </p>
        </Fold>
      </Section>

      <Section id="known-limits" title="Scope and facts" fold hint="What each rail checks">
        <ul className="flex list-disc flex-col gap-2 pl-5 text-[15px] text-po-grey">
          {KNOWN_LIMITS.map((l) => (
            <li key={l.slice(0, 40)}>{l}</li>
          ))}
        </ul>
        <p className="text-[15px] text-po-grey" data-testid="fee-limit">
          {ccdPayFeeSentence()}
        </p>
      </Section>




      <Section id="words" title="Glossary and words we do not use" fold hint="Plain definitions">
        <dl className="divide-y divide-po-line">
          {GLOSSARY.map(([term, def]) => (
            <KeyValue key={term} label={term}>
              {term === 'Reservation' ? reservationDefinition(config.data?.reservation_secs) : def}
            </KeyValue>
          ))}
        </dl>
        <Fold title="Words we do not use, and why">
          <dl className="divide-y divide-po-line">
            {BANNED_WORDS.map(({ word, reason }) => (
              <div key={word} className="grid gap-1 py-2 sm:grid-cols-[220px_1fr] sm:gap-4">
                <dt className="font-medium text-po-ink">&ldquo;{word}&rdquo;</dt>
                <dd>{reason}</dd>
              </div>
            ))}
          </dl>
        </Fold>
      </Section>
      </Group>
    </div>
  )
}
