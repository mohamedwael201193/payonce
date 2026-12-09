// EU AI Act Art. 12 log fields for PayOnce records (workshop 4, Doris Benda's list: which agent / which model,
// the task, who gave the task, who authorised a specific action, the decisions the agent made, anything
// payment-related (lock, amount, recipients, transaction hash), errors and failures, human overrides), plus an
// event timestamp, the provider and a retention of at least 6 months.
// These fields are attached as a SIBLING of the hashed/signed record, so every existing record hash and
// post-quantum signature stays verifiable byte for byte.
import { OWNER_ADDRESS } from './config.mjs';

export const ART12_PROVIDER = 'PayOnce (provider of the PayOnce agent system), operated by the owner account 42jaZZgd… on Concordium testnet';

export const ART12_MODEL_ACCURATE =
  'Planner: NEAR AI (z-ai/glm-5.3-flash) chooses the next tool call. The payment decision itself is enforced outside the model by deterministic policy: check_payee verdict, vendor list, mandate caps, consent gate and co-signer decide().';

export const ART12_RETENTION_MIN = 'At least 6 months from the event date (EU AI Act Art. 12). The provider keeps the record; only its hash is anchored on chain.';

export const ART12_OWNER_ROUTE = {
  summary: 'The lawful route back to the human or business behind an account is Concordium\'s own process: the CIS-8004 registry owner account, then the identity provider that issued its Concordium ID, then disclosure only on a court order through the Privacy Guardians.',
  steps: [
    { step: 1, what: 'Registry owner account', detail: 'The agent\'s CIS-8004 token on <12802,0> names its owner account (read from finalized chain state).' },
    { step: 2, what: 'Concordium ID identity provider', detail: 'The owner account\'s credential was issued by a Concordium identity provider, which holds the identity behind the account.' },
    { step: 3, what: 'Court order via the Privacy Guardians', detail: 'Disclosure happens only on a court order; the Privacy Guardians (lawyers, 2-of-3) are part of that process. No single party can link a person\'s real identity with their on-chain accounts.' },
  ],
  note: 'PayOnce records the accounts and hashes involved and points to this route; it cannot identify or unmask anyone itself. Not legal advice.',
};

const plusMonths = (iso, months) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
};

/** Art. 12 sibling block for a payable receipt's art12 object. */
/** The Art. 12 sibling sits outside the hashed and signed bytes: show the fresh verifier count there. */
function liveVerifierDecision(decisions, verifier) {
  if (!decisions || !verifier || typeof decisions !== 'object' || typeof decisions.verifier !== 'string') return decisions ?? null;
  if (!verifier.total) return decisions;
  return { ...decisions, verifier: `after-pay verifier ${verifier.passed}/${verifier.total} (checked ${verifier.checked_at})` };
}

export function art12SiblingForReceipt(receipt) {
  const a = receipt?.art12 ?? {};
  const txs = Array.isArray(receipt?.txs) ? receipt.txs : [];
  // The event is the payment: its time is the block time of the payment transaction (`payment_at`, read once from the chain and
  // stored). The re-verification time is a separate field, so reading a receipt never changes the event time.
  const reverifiedAt = a.anchor_verified_at ?? receipt?.verifier?.checked_at ?? null;
  const paymentAt = receipt?.payment_at ?? txs[0]?.block_time ?? null;
  const eventAt = paymentAt ?? reverifiedAt;
  const agent = a.agent ?? null;
  return {
    schema: 'payonce-art12/2',
    event_timestamp: eventAt,
    event_timestamp_source: paymentAt ? 'block time of the payment transaction' : (a.anchor_verified_at ? 'Art. 12 anchor verified on chain' : (receipt?.verifier?.checked_at ? 'after-pay verifier run' : null)),
    reverified_at: reverifiedAt,
    reverified_source: a.anchor_verified_at ? 'Art. 12 anchor re-verified on chain' : (receipt?.verifier?.checked_at ? 'after-pay verifier run' : null),
    provider: ART12_PROVIDER,
    agent,
    owner_account: agent?.owner ?? OWNER_ADDRESS,
    // One source: the model statement inside the hashed, anchored record. A sibling never restates it differently.
    model: a.model ?? ART12_MODEL_ACCURATE,
    task: a.task ?? null,
    task_giver: a.task_giver ?? null,
    authoriser: a.authoriser ?? null,
    decisions: liveVerifierDecision(a.decisions, receipt?.verifier),
    payment: a.payment ?? null,
    errors: a.errors ?? [],
    human_overrides: a.human_overrides ?? [],
    consent: a.consent ?? null,
    retention: { minimum: ART12_RETENTION_MIN, retain_until: eventAt ? plusMonths(eventAt, 6) : null },
    integrity: { nonce: a.nonce ?? null, record_hash: a.record_hash ?? null, anchor_tx: a.anchor_tx ?? null, anchor_url: a.anchor_url ?? null },
    owner_route: ART12_OWNER_ROUTE,
    basis: 'EU AI Act Art. 12 logging fields as listed in Concordium workshop 4; not legal advice',
  };
}

/** Art. 12 sibling block for a PVOPQ2 post-quantum payment record (sibling of `record`; the signed bytes are untouched). */
export function art12SiblingForPqReceipt(r) {
  const rec = r?.record ?? {};
  const pay = rec.payment ?? {};
  const v = rec.verdict ?? {};
  const eventAt = rec.attested_at ?? v.checked_at ?? null;
  const buyer = { name: 'PayOnce Buyer', registry_token: 1488, registry: '<12802,0>', owner: pay.payer ?? null, badge: 'JyP9Xp5bhbLsQrw7yTyph' };
  const verdict = v.verdict ?? null;
  return {
    schema: 'payonce-art12/2',
    event_timestamp: eventAt,
    event_timestamp_source: 'PVOPQ2 attested_at (post-quantum signed record)',
    provider: ART12_PROVIDER,
    agent: buyer,
    owner_account: pay.payer ?? null,
    model: ART12_MODEL_ACCURATE,
    task: `Verify the payee and pay ${pay.amount_micro ? `${Number(pay.amount_micro) / 1e6} CCD` : 'the invoice'} to the account named on the invoice${v.invoice_name ? ` ("${v.invoice_name}")` : ''}`,
    task_giver: pay.payer ? `Owner of the paying account ${pay.payer} (buyer agent #1488)` : null,
    authoriser: 'The owner behind the paying account: the payment is signed by the payer account and gated by the check_payee verdict (MATCH pays; CLOSE_MATCH and UNVERIFIED ask a person; NO_MATCH refuses).',
    decisions: {
      payee_verdict: verdict,
      payable: v.payable ?? null,
      checked_at: v.checked_at ?? null,
      evidence_hash: v.evidence_hash ?? null,
    },
    payment: {
      lock: `${pay.entrypoint ?? 'payable_registry_v3.pay_ccd'} on ${pay.book ?? '<13172,0>'}: forwards the funds to the payee in the same transaction`,
      amount_micro: pay.amount_micro ?? null,
      asset: 'CCD',
      recipients: pay.payee ? [pay.payee] : [],
      payer: pay.payer ?? null,
      tx_hashes: pay.tx ? [pay.tx] : [],
      sponsored: pay.sponsored ?? null,
      block_hash: pay.block_hash ?? null,
    },
    errors: [],
    human_overrides: [],
    retention: { minimum: ART12_RETENTION_MIN, retain_until: eventAt ? plusMonths(eventAt, 6) : null },
    integrity: {
      record_sha256: r?.record_sha256 ?? null,
      signatures: (r?.signatures ?? []).map((s) => s.alg),
      ledger: r?.ledger ?? null,
    },
    owner_route: ART12_OWNER_ROUTE,
    basis: 'EU AI Act Art. 12 logging fields as listed in Concordium workshop 4; not legal advice',
  };
}

const csvCell = (x) => {
  const s = x == null ? '' : (typeof x === 'object' ? JSON.stringify(x) : String(x));
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const ART12_EXPORT_COLUMNS = [
  'seq', 'event_timestamp', 'kind', 'agent', 'agent_registry_token', 'owner_account', 'model', 'task', 'task_giver', 'authoriser',
  'decision_verdict', 'payment_lock', 'amount_micro', 'payer', 'recipients', 'tx_hashes', 'errors', 'human_overrides',
  'retention_minimum', 'retain_until', 'record_hash', 'prev_hash', 'entry_hash',
];

/** One export row per verdict-ledger entry. */
export function art12RowForLedgerEntry(e) {
  const x = e?.entry ?? {};
  const at = x.checked_at ?? e?.at ?? null;
  const kind = x.kind ?? 'check';
  const recipients = [x.payee ?? x.counterparty].filter(Boolean);
  const txs = [x.tx_hash, x.payment_tx, x.anchor_tx].filter(Boolean);
  return {
    seq: e?.seq ?? null,
    event_timestamp: at,
    kind,
    agent: 'PayOnce Buyer',
    agent_registry_token: 1488,
    owner_account: x.payer ?? x.account ?? null,
    model: ART12_MODEL_ACCURATE,
    task: kind === 'check' ? `Verification of Payee check for ${x.payee ?? ''}` : `Ledger event ${kind}`,
    task_giver: x.seller ? `Seller ${x.seller}` : (x.counterparty ? `Counterparty ${x.counterparty}` : null),
    authoriser: 'Owner behind the paying account; deterministic policy (verdict, vendor list, mandate caps, consent gate)',
    decision_verdict: x.verdict ?? null,
    payment_lock: x.book ? `payable book ${x.book} (pay_ccd forwards funds in the same transaction)` : null,
    amount_micro: x.amount ?? x.amount_micro ?? null,
    payer: x.payer ?? x.account ?? null,
    recipients: recipients.join(' '),
    tx_hashes: txs.join(' '),
    errors: '',
    human_overrides: kind === 'approval' ? `Payer wallet-signed approval ${x.approval_id ?? ''} for a ${x.verdict ?? ''} verdict`.trim() : '',
    retention_minimum: ART12_RETENTION_MIN,
    retain_until: at ? plusMonths(at, 6) : null,
    record_hash: x.evidence_hash ?? x.record_sha256 ?? null,
    prev_hash: e?.prev ?? null,
    entry_hash: e?.hash ?? null,
  };
}

export function rowsToCsv(rows, columns = ART12_EXPORT_COLUMNS) {
  return [columns.join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n';
}
