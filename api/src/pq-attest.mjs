// Quantum-durable payee proofs (PVOPQ2). Testnet.
//
// Concordium's roadmap (PQC Attestation Layer, Jan 2027; CTO AMA 26 Nov 2026) has validators sign quantum-safe
// attestations of blocks, so a future quantum computer cannot rewrite history without contradicting them. PayOnce does
// the same today for the part of history an agent payment depends on:
//
//   record = { payment tx + its block hash, the payee's accept_payee binding tx + its block hash, the proof_anchor the
//              payee signed, the VoP verdict (at payment time when PayOnce paid), the PQ key fingerprints }
//   record_sha256 = sha256(canonicalJson(record))
//   ledger entry  = { kind: 'pq_attest', payment_tx, record_sha256, ... }  -> hash chain -> registerData PVOH1 anchor
//   message       = "PVOPQ2|" + record_sha256 + "|" + ledger seq + "|" + payment block hash + "|" + binding block hash
//   signatures    = ML-DSA-65 (FIPS 204, lattice) AND SLH-DSA-SHA2-128f (FIPS 205, hash-based)
//
// The trust path of a verified receipt uses only SHA-256 and the two PQ signatures. Limits (stated): the payment and
// the binding are Ed25519 transactions and the identity proof is discrete-log ZK; a quantum computer could forge NEW
// ones. What it cannot do is make this signed record agree with a rewritten history. This is one signer (PayOnce),
// not validator consensus: it is evidence of what PayOnce read from the chain, not a replacement for Concordium's layer.
import { canonicalJson, sha256Hex } from './vop.mjs';

export const PVOPQ2 = 'PVOPQ2';
const HEX64 = /^[0-9a-f]{64}$/;
const bookStr = (a) => (a && a.index != null ? `<${a.index},${a.subindex ?? 0}>` : null);

export class PqAttestError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

/** Parse a wallet-proxy submissionStatus of a PayOnce pay_ccd. Returns null when it is not a successful one. */
export function parsePayment(ws, books) {
  if (!ws || ws.status !== 'finalized' || ws.outcome !== 'success') return null;
  const trace = Array.isArray(ws.trace) ? ws.trace : [];
  const pay = trace.find((t) => t.type === 'updated' && String(t.receiveName ?? '').endsWith('.pay_ccd') && books.includes(bookStr(t.address)));
  if (!pay) return null;
  const book = bookStr(pay.address);
  const tr = trace.find((t) => t.type === 'transferred' && bookStr(t.from) === book && typeof t.to === 'string');
  if (!tr) return null;
  const reg = trace.find((t) => t.type === 'updated' && String(t.receiveName ?? '').endsWith('.agentOf'));
  return {
    tx: ws.transactionHash ?? null, block_hash: ws.blockHashes?.[0] ?? null, book, entrypoint: pay.receiveName,
    payer: ws.sender ?? null, payee: tr.to, amount_micro: String(tr.amount),
    registry_call: reg ? { contract: bookStr(reg.address), entrypoint: reg.receiveName } : null,
    sponsored: !!ws.sponsor,
  };
}

/** Parse the payee's own accept_payee on `book`; it must be signed by the payee and carry `proofAnchor`. */
export function parseBinding(ws, { payee, book, proofAnchor }) {
  if (!ws || ws.status !== 'finalized' || ws.outcome !== 'success' || ws.sender !== payee) return null;
  const t = (ws.trace ?? []).find((x) => x.type === 'updated' && String(x.receiveName ?? '').endsWith('.accept_payee') && bookStr(x.address) === book);
  if (!t) return null;
  const anchor = String(proofAnchor ?? '').toLowerCase();
  const carries = HEX64.test(anchor) && String(t.message ?? '').toLowerCase().includes(anchor);
  return { tx: ws.transactionHash ?? null, block_hash: ws.blockHashes?.[0] ?? null, book, entrypoint: t.receiveName, signer: ws.sender, proof_anchor: carries ? anchor : null, sponsored: !!ws.sponsor };
}

export const messageFor = ({ record_sha256, seq, payBlock, bindBlock }) => `${PVOPQ2}|${record_sha256}|${seq}|${payBlock}|${bindBlock ?? '-'}`;

/** Which evidence rests on what, and what a large quantum computer changes. Shipped inside every record. */
export const QUANTUM_TABLE = [
  { part: 'This record, the verdict ledger, evidence hashes', rests_on: 'SHA-256', after_q_day: 'holds (Grover: ~128-bit)' },
  { part: 'PayOnce signature over this record', rests_on: 'ML-DSA-65 + SLH-DSA-SHA2-128f', after_q_day: 'holds unless lattices AND hashes both fall' },
  { part: 'Block hashes of the payment and the binding', rests_on: 'SHA-256, pinned in this PQ-signed record', after_q_day: 'a rewritten block no longer matches the pin' },
  { part: 'Payment and payee-binding signatures', rests_on: 'Ed25519 (Concordium accounts)', after_q_day: 'new forgeries possible; history protected by the pins and by Concordium PQC attestations (roadmap Jan 2027)' },
  { part: 'Identity proof (business legal name)', rests_on: 'discrete-log ZK (Pedersen, Sigma)', after_q_day: 'new forgeries possible; this proof is pinned by its proof_anchor in the binding tx and here' },
];

/**
 * deps: { pq() -> { keys, slh, m } | null, txStatus(hash) -> wallet-proxy json, check({payee, name}) -> verdict,
 *         findBindTx(payee, book) -> hash|null, ledger: {append, anchorHead}, kv: {get, put}, books: ['<13173,0>', ...], now? }
 */
export function createPqAttest(deps) {
  const now = deps.now ?? Date.now;
  const inflight = new Map();

  async function get(tx) {
    const h = String(tx ?? '').toLowerCase();
    if (!HEX64.test(h)) throw new PqAttestError(400, 'bad_tx', 'payment_tx must be a 64-hex transaction hash.');
    const r = await deps.kv.get('pq_attest', h);
    if (!r) throw new PqAttestError(404, 'no_receipt', 'No quantum-durable receipt for this payment yet: POST /api/pq/attest {payment_tx, name}.');
    return r;
  }

  async function build({ payment_tx, name, check: atPayment, extra }) {
    const p = await deps.pq();
    if (!p?.keys) throw new PqAttestError(503, 'no_pq_key', 'The post-quantum key is not configured on this server.');
    const ws = await deps.txStatus(payment_tx);
    const pay = parsePayment(ws, deps.books);
    if (!pay) throw new PqAttestError(422, 'not_a_payment', 'That transaction is not a finalized, successful PayOnce pay_ccd on a PayOnce book.');
    pay.tx ??= payment_tx;
    const nm = String(name ?? '').trim().slice(0, 140);
    const verdictRaw = atPayment ?? (nm ? await deps.check({ payee: pay.payee, name: nm }) : null);
    if (!verdictRaw) throw new PqAttestError(400, 'name_required', 'Give the invoice name the agent paid (name).');
    const proofAnchor = verdictRaw.subject?.book?.proof_anchor ?? verdictRaw.subject?.proof_anchor ?? null;
    const bindTx = await deps.findBindTx(pay.payee, pay.book).catch(() => null);
    const binding = bindTx ? parseBinding(await deps.txStatus(bindTx).catch(() => null), { payee: pay.payee, book: pay.book, proofAnchor }) : null;
    if (binding) binding.tx ??= bindTx;
    const pins = [{ of: 'payment', tx: pay.tx, block_hash: pay.block_hash }];
    if (binding) pins.push({ of: 'payee_binding', tx: binding.tx, block_hash: binding.block_hash });
    for (const [of, h] of Object.entries(extra ?? {})) {
      if (!HEX64.test(String(h ?? ''))) continue;
      const s = await deps.txStatus(h).catch(() => null);
      if (s?.status === 'finalized' && s.blockHashes?.[0]) pins.push({ of, tx: h, block_hash: s.blockHashes[0] });
    }
    const info = { ml_dsa_65: p.m.publicKeyInfo(p.keys).public_key_sha256, slh_dsa_sha2_128f: p.slh ? p.m.slhPublicKeyInfo(p.slh).public_key_sha256 : null };
    const record = {
      v: PVOPQ2, network: 'testnet', attested_at: new Date(now()).toISOString(),
      payment: pay,
      payee_binding: binding,
      verdict: {
        source: atPayment ? 'at_payment' : 'at_attestation',
        invoice_name: nm || verdictRaw.subject?.invoice_name || null,
        verdict: verdictRaw.verdict, payable: !!verdictRaw.payable,
        verified_name: verdictRaw.verified_name ?? null, verified_country: verdictRaw.verified_country ?? null,
        identity_kind: verdictRaw.identity_kind ?? null, standin: !!verdictRaw.standin,
        idp_index: verdictRaw.subject?.book?.idp_index ?? null, proof_anchor: proofAnchor,
        evidence_hash: verdictRaw.evidence_hash ?? null, checked_at: verdictRaw.checked_at ?? null,
      },
      history_pins: pins,
      pq_keys_sha256: info,
      quantum_table: QUANTUM_TABLE,
    };
    const record_sha256 = sha256Hex(canonicalJson(record));
    const led = await deps.ledger.append({ kind: 'pq_attest', payment_tx: pay.tx, payee: pay.payee, record_sha256, pq_keys_sha256: info });
    const message = messageFor({ record_sha256, seq: led.seq, payBlock: pay.block_hash, bindBlock: binding?.block_hash });
    const signatures = p.m.dualSign(p.keys, p.slh, message);
    const out = {
      record, record_sha256, message, signatures,
      ledger: { seq: led.seq, entry_hash: led.entry_hash, prev_hash: led.prev_hash },
      key_url: '/api/pq/key', verify: `node api/scripts/verify-pq-receipt.mjs --tx ${pay.tx}`,
      limits: 'Quantum-durable evidence, not quantum-safe payments: the payment and binding are Ed25519 transactions and the identity proof is discrete-log ZK. One signer (PayOnce), not validator consensus.',
    };
    await deps.kv.put('pq_attest', pay.tx, out);
    const idx = (await deps.kv.get('pq_attest_index', 'latest').catch(() => null))?.items ?? [];
    await deps.kv.put('pq_attest_index', 'latest', { items: [{ tx: pay.tx, payee: pay.payee, verdict: record.verdict.verdict, name: record.verdict.verified_name, at: record.attested_at, seq: led.seq }, ...idx.filter((x) => x.tx !== pay.tx)].slice(0, 25) }).catch(() => {});
    deps.ledger.anchorHead({ urgent: true }).catch(() => {});
    return out;
  }

  /** Create (once) the receipt for a payment; a second call returns the stored one. */
  async function attest({ payment_tx, name, check, extra } = {}) {
    const h = String(payment_tx ?? '').toLowerCase();
    if (!HEX64.test(h)) throw new PqAttestError(400, 'bad_tx', 'payment_tx must be a 64-hex transaction hash.');
    const have = await deps.kv.get('pq_attest', h).catch(() => null);
    if (have) return { ...have, existing: true };
    if (!inflight.has(h)) inflight.set(h, build({ payment_tx: h, name, check, extra }).finally(() => inflight.delete(h)));
    return inflight.get(h);
  }

  async function latest() { return (await deps.kv.get('pq_attest_index', 'latest').catch(() => null)) ?? { items: [] }; }

  return { attest, get, latest };
}
