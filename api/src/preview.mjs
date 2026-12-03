// Preview before you pay (R21): GET /api/vop/preview and the MCP tool preview_payment.
//
// Returns the check_payee verdict AND what the v3 book would do, as node dry runs (InvokeInstance): the node runs the real
// contract code on the current finalized state as the given invoker and returns success or its refusal code. Nothing is
// signed, nothing is sent, no fee is paid.
//
//   step "invoice"  dry run of register_payable as the seller: would the book accept an invoice to this payee?
//   step "ack"      dry run of acknowledge_payee as the payer: would the chain record this payer's acknowledgment?
//   step "pay"      dry run of pay_ccd as the payer on an existing unpaid invoice (only when payable_id is given)
//
// A dry run that gets no answer from the node (429 / UNAVAILABLE) is reported as "no_answer", never as a refusal.
import { createHash, randomBytes } from 'node:crypto';
import { AccountAddress, ContractAddress, ReceiveName, Parameter, CcdAmount } from '@concordium/web-sdk';
import {
  DEMO_V3, v3Label, serRegisterPayable, serPayableKey, serAcknowledgePayee, getPayeeRecord, getPayeeAck, getPayableV3,
} from './vop-chain.mjs';
import { CODE_NAMES } from './vop-attacks.mjs';

const TRANSIENT = /\b429\b|UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|timed? ?out|timeout|ECONNRESET|ECONNREFUSED|EAI_AGAIN|socket hang up|fetch failed|node busy/i;
const sha = (s) => createHash('sha256').update(s).digest('hex');
const codeName = (c) => (c == null ? null : `${c} ${CODE_NAMES[String(c)] ?? ''}`.trim());

export class PreviewError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

/**
 * deps: { client() -> grpc client, check(input) -> check_payee answer, book?, seller, token (seller agent token), now() }
 */
export function createPreview(deps) {
  const book = deps.book ?? DEMO_V3;
  const now = deps.now ?? Date.now;
  const contract = () => ContractAddress.create(book.index, book.subindex);

  async function dryRun(step, invoker, entrypoint, param, amountMicro = 0n) {
    const base = { step, entrypoint: `${book.name}.${entrypoint}`, invoker, dry_run: true, signed: false, sent: false };
    try {
      const res = await deps.client().invokeContract({
        invoker: AccountAddress.fromBase58(invoker), contract: contract(), method: ReceiveName.fromString(`${book.name}.${entrypoint}`),
        parameter: Parameter.fromBuffer(param), amount: CcdAmount.fromMicroCcd(BigInt(amountMicro)),
      });
      if (res.tag === 'success') return { ...base, outcome: 'would_succeed', reject: null };
      const code = res.reason?.rejectReason ?? res.reason?.contents?.rejectReason;
      if (code == null) return { ...base, outcome: 'no_answer', reject: null, node_reason: res.reason?.tag ?? null };
      return { ...base, outcome: 'would_refuse', reject: codeName(Number(code)) };
    } catch (e) {
      const msg = String(e?.message ?? e);
      return { ...base, outcome: TRANSIENT.test(msg) ? 'no_answer' : 'error', reject: null, error: msg.slice(0, 160) };
    }
  }

  /**
   * input: { payee, legal_name|name, payer?, amount_micro?, payable_id?, seller?, delivery_hash? }
   */
  async function preview(input = {}) {
    const payee = String(input.payee ?? '').trim();
    const name = String(input.legal_name ?? input.name ?? '').trim();
    const payer = input.payer ? String(input.payer).trim() : null;
    const seller = input.seller ? String(input.seller).trim() : deps.seller;
    if (!payee) throw new PreviewError(400, 'bad_payee', 'payee is required (a Concordium account address).');
    if (!name) throw new PreviewError(400, 'bad_name', 'name (the payee name on the invoice) is required.');
    for (const [k, v] of [['payee', payee], ['payer', payer], ['seller', seller]]) {
      if (v == null) continue;
      try { AccountAddress.fromBase58(v); } catch { throw new PreviewError(400, 'bad_address', `${k} is not a Concordium account address.`); }
    }
    const amount = /^\d{1,13}$/.test(String(input.amount_micro ?? '')) ? BigInt(input.amount_micro) : 1000n;
    if (amount < 1n) throw new PreviewError(400, 'bad_amount', 'amount_micro must be at least 1.');
    const delivery = input.delivery_hash ? String(input.delivery_hash).trim().toLowerCase() : null;
    if (delivery && !/^[0-9a-f]{64}$/.test(delivery)) throw new PreviewError(400, 'bad_delivery_hash', 'delivery_hash is a 64-hex SHA-256 of the delivery note or receipt.');

    const check = await deps.check({ seller, payee, legal_name: name, buyer: payer ?? undefined });
    const [rec, ack] = await Promise.all([
      getPayeeRecord(deps.client(), seller, payee, book).catch(() => undefined),
      payer ? getPayeeAck(deps.client(), payer, seller, payee, book).catch(() => undefined) : Promise.resolve(undefined),
    ]);

    const steps = [];
    // 1. invoice: register_payable as the seller, with a random id that does not exist.
    const pid = 9_100_000_000_000n + BigInt(`0x${randomBytes(4).toString('hex')}`);
    if (seller !== deps.seller) {
      // The agent token below belongs to the PayOnce demo seller; dry-running it as another seller would only show -10.
      steps.push({ step: 'invoice', entrypoint: `${book.name}.register_payable`, invoker: seller, dry_run: true, signed: false, sent: false, outcome: 'skipped', reject: null, note: `Only the PayOnce demo seller ${deps.seller} can be dry-run here: the invoice dry run uses its own agent token.` });
    } else steps.push(await dryRun('invoice', seller, 'register_payable', serRegisterPayable({
      payable_id: pid, payee, amount, asset: 'CCD', due_ms: now() + 86_400_000, doc_hash: sha(`preview ${pid}`),
      agent_token: BigInt(deps.token), expected_payer: payer && payer !== seller ? payer : null, legal_ref: null,
    })));

    // 2. acknowledgment: acknowledge_payee as the payer, with the verdict the check gave.
    const verdictCode = check?.verdict === 'MATCH' ? 0 : check?.verdict === 'CLOSE_MATCH' ? 1 : check?.verdict === 'NO_MATCH' ? 2 : 3; // 0 Match, 1 CloseMatch, 2 NoMatch, 3 NotPossible
    if (payer && payer !== seller && payer !== payee) {
      steps.push(await dryRun('ack', payer, 'acknowledge_payee', serAcknowledgePayee({
        seller, payee, version: rec?.version ?? 1, verdict: verdictCode, evidence_hash: check?.evidence_hash ?? sha('preview'),
      })));
    }

    // 3. payment: pay_ccd as the payer on an existing invoice, if one is named.
    let payable = null;
    if (input.payable_id != null && input.payable_id !== '') {
      if (!/^\d{1,19}$/.test(String(input.payable_id))) throw new PreviewError(400, 'bad_payable_id', 'payable_id is an integer.');
      payable = await getPayableV3(deps.client(), seller, input.payable_id, book).catch(() => undefined);
      if (payer) steps.push(await dryRun('pay', payer, 'pay_ccd', serPayableKey({ seller, payable_id: input.payable_id }), BigInt(payable?.amount ?? amount)));
    }

    const verdict = check?.verdict ?? null;
    const payStep = steps.find((s) => s.step === 'pay');
    const invoiceStep = steps.find((s) => s.step === 'invoice');
    const ackStep = steps.find((s) => s.step === 'ack');
    const contractWouldPay = payStep ? payStep.outcome === 'would_succeed' : null;
    const ackCurrent = !!(ack && rec && ack.version === rec.version);

    let decision; let why;
    if (verdict === 'NO_MATCH') { decision = 'do_not_pay'; why = 'No match: the account does not belong to the name on the invoice.'; }
    else if (verdict === 'UNVERIFIED') { decision = 'person_decides'; why = 'Verification not possible: no name proof for this account. The chain would refuse a payment (-36).'; }
    else if (verdict === 'CLOSE_MATCH') { decision = 'person_decides'; why = 'Close match: a person must sign an approval with the payer wallet before anything is paid.'; }
    else if (verdict === 'MATCH') {
      if (contractWouldPay === true) { decision = 'pay'; why = 'Match, and the contract dry run of this payment would succeed.'; }
      else if (payStep?.outcome === 'would_refuse') { decision = 'do_not_pay'; why = `Match on the name, but the contract would refuse this payment (${payStep.reject}).`; }
      else if (payStep) { decision = 'retry'; why = 'Match on the name, but the node did not answer the payment dry run. Nothing was decided; try again.'; }
      else if (invoiceStep?.outcome === 'would_refuse') { decision = 'do_not_pay'; why = `Match on the name, but the book would refuse an invoice to this payee (${invoiceStep.reject}).`; }
      else if (invoiceStep && !['would_succeed', 'skipped'].includes(invoiceStep.outcome)) { decision = 'retry'; why = 'Match on the name, but the node did not answer the invoice dry run. Nothing was decided; try again.'; }
      else { decision = 'pay_after_acknowledgment'; why = ackCurrent ? 'Match. The payer already acknowledged this payee version; the payment can go ahead.' : 'Match. Before paying, the payer records an acknowledgment of this payee on the book (sponsored, no fee for the payer).'; }
    } else { decision = 'unknown'; why = 'No verdict.'; }

    return {
      preview: true,
      nothing_signed: true,
      nothing_sent: true,
      network: 'Concordium testnet',
      book: v3Label(book),
      input: { seller, payee, name, payer, amount_micro: amount.toString(), payable_id: input.payable_id ?? null },
      verdict,
      payable: !!check?.payable,
      decision,
      why,
      contract: {
        book: v3Label(book),
        payee_binding: rec === undefined ? 'no_answer' : rec === null ? 'none' : { status: rec.status, version: rec.version, mature_at: rec.mature_at_ms ? new Date(rec.mature_at_ms).toISOString() : null },
        payer_acknowledgment: !payer ? 'no payer given' : ack === undefined ? 'no_answer' : ack === null ? 'none' : { version: ack.version, current: ackCurrent },
        invoice: payable === undefined ? 'no_answer' : payable === null ? (input.payable_id ? 'not found' : 'no payable_id given') : { payable_id: payable.payable_id, status: payable.status?.tag, amount_micro: payable.amount, payee: payable.payee, payee_version: payable.payee_version },
        dry_runs: steps,
        how: 'Each dry run is InvokeInstance on the node: the real contract runs on the current finalized state as the invoker. Nothing is signed or sent.',
      },
      ...(delivery ? { delivery_hash: delivery, delivery_note: 'Optional reference to a delivery note or receipt (SHA-256). PayOnce does not hold funds; this only ties the evidence to the verdict.' } : {}),
      check,
      checked_at: new Date(now()).toISOString(),
    };
  }
  return { preview };
}
