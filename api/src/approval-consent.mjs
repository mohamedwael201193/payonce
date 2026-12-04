// V&A consent anchor for a Close match (workshop 1, Peter: "the undisputed anchor of me saying yes to this
// question"). A Close match stops the agent and asks a person. The person signs the approval with their own wallet
// (approvals.mjs). This module anchors that signed yes with Concordium Verify and Access:
//   1. VRA: a Verification Request whose challenge (context nonce) is sha256 of the consent text. The consent text
//      names the approval id, the payer, the payee, the invoice name, the amount and the check_payee evidence hash.
//   2. The owner's Concordium ID presentation answers that request (built from the request anchor; the node verifies it).
//   3. VAA: the Verification Audit Record of that presentation is anchored.
// Only hashes and labels go on chain. Testnet only. Sends happen once; an unknown outcome is recorded, never resent.
import { sha256Hex } from './consent.mjs';

export class ApprovalConsentError extends Error {
  constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra; }
}

const micro = (m) => { const v = BigInt(m); const f = (v % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, ''); return `${v / 1_000_000n}${f ? `.${f}` : ''} CCD`; };

/** The exact consent text a Close-match approval anchors. Deterministic from the approval record. */
export function closeMatchConsentText(a) {
  return [
    'PayOnce consent v1 (Concordium testnet)',
    `I consent: the payer ${a.payer} may pay ${micro(a.amount_micro)} to account ${a.payee}.`,
    `Invoice payee name: ${a.name}`,
    `check_payee verdict: ${a.verdict} (evidence ${a.evidence_hash})`,
    `Invoice hash: ${a.invoice_hash}`,
    `Wallet-signed approval id: ${a.id}`,
    `Approval hash: ${a.approval_hash}`,
  ].join('\n');
}

export function publicApprovalConsent(r) {
  if (!r) return null;
  const tx = (h) => (h ? `https://ccdexplorer.io/testnet/transaction/${h}` : null);
  return {
    approval_id: r.approvalId,
    kind: 'close_match_consent',
    status: r.status,
    consent_text: r.question,
    consent_sha256: r.consentSha256,
    vra_tx: r.vraTx ?? null,
    vra_url: tx(r.vraTx),
    vaa_tx: r.vaaTx ?? null,
    vaa_url: tx(r.vaaTx),
    presentation: r.presentation ?? null,
    node_verified: r.nodeVerified ?? null,
    created_at: r.createdAt ?? null,
    approved_at: r.approvedAt ?? null,
    approval: r.approval ?? null,
    basis: 'Concordium Verify and Access V1: the VRA challenge is sha256 of the consent text; the VAA anchors the audit record of the presentation that answered it.',
  };
}

/**
 * deps: { kv, approvals (createApprovals instance), anchorVra(record), approveHeadless(record), budget(ip) }
 */
export function createApprovalConsent(deps) {
  const NS = 'approval_consent';

  async function loadApproval(id) {
    if (!/^[0-9a-f]{24}$/.test(String(id ?? ''))) throw new ApprovalConsentError(400, 'bad_id', 'Unknown approval id.');
    let a;
    try { a = await deps.approvals.get(id); } catch (e) { throw new ApprovalConsentError(e.status ?? 404, e.code ?? 'not_found', e.message); }
    if (a && a.id == null && a.approval_id) a.id = a.approval_id;
    if (!a?.approved) throw new ApprovalConsentError(409, 'not_approved', 'This approval is not signed by the payer yet. Sign it first (POST /api/approvals/:id/verify).');
    return a;
  }

  async function get(id) {
    const r = await deps.kv.get(NS, String(id));
    if (!r) return { approval_id: id, kind: 'close_match_consent', status: 'none', note: 'No V&A consent anchor exists for this approval. POST /api/approvals/:id/consent-anchor to anchor one.' };
    return publicApprovalConsent(r);
  }

  async function anchor(id, ip = 'ip') {
    const a = await loadApproval(id);
    if (a.verdict !== 'CLOSE_MATCH') throw new ApprovalConsentError(409, 'not_close_match', `This approval is for verdict ${a.verdict}; the consent anchor is for a Close match.`);
    const existing = await deps.kv.get(NS, id);
    if (existing?.status === 'approved' && existing.vaaTx) return { ...publicApprovalConsent(existing), already_anchored: true };
    const b = await deps.budget?.(ip);
    if (b && b.allowed === false) throw new ApprovalConsentError(429, 'budget_exhausted', 'The consent-anchor budget is used up for this hour.', { retryable: true });

    const text = closeMatchConsentText({ id, payer: a.payer, payee: a.payee, name: a.name, amount_micro: a.amount_micro, verdict: a.verdict, evidence_hash: a.evidence_hash, invoice_hash: a.invoice_hash, approval_hash: a.approval_hash });
    let record = existing && existing.vraTx ? existing : {
      approvalId: id,
      payableId: `approval-${id}`,
      seller: a.payer,
      status: 'requested',
      question: text,
      consentSha256: sha256Hex(text),
      connectionId: `po-cm-${id}`,
      vaaInfo: { app: 'payonce', label: `po-cm-${id}`, consentSha256: sha256Hex(text) },
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
      approval: { payer: a.payer, payee: a.payee, name: a.name, amount_micro: a.amount_micro, verdict: a.verdict, evidence_hash: a.evidence_hash, approval_hash: a.approval_hash, approved_at: a.approved_at ?? null, ledger_seq: a.ledger?.seq ?? null },
      vraTx: null, vaaTx: null, requestJson: null,
    };
    record.connectionId ??= `po-cm-${id}`;
    delete record.contextString;
    await deps.kv.put(NS, id, record);
    if (!record.vraTx) {
      record = await deps.anchorVra(record);
      record = { ...record, approvalId: id };
      await deps.kv.put(NS, id, record);
    }
    const done = await deps.approveHeadless(record);
    const updated = { ...record, ...(done.record ?? {}), approvalId: id, status: 'approved', vaaTx: done.vaaTx ?? done.record?.vaaTx ?? null, nodeVerified: done.nodeVerified ?? null, presentation: 'owner Concordium ID (built from the VRA anchor, verified by the node)', approvedAt: new Date().toISOString() };
    await deps.kv.put(NS, id, updated);
    return publicApprovalConsent(updated);
  }

  return { get, anchor };
}
