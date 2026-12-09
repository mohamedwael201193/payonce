// Keyless verification of a post-quantum signed payee record (PVOPQ2). Used by api/scripts/verify-pq-receipt.mjs and tests.
// Every row says which cryptography it rests on, so "Q-day mode" can show what still stands when Ed25519 and
// discrete-log ZK are assumed broken.
import { createHash } from 'node:crypto';
import { canonicalJson, sha256Hex } from './vop.mjs';
import { verifyOne, PQ_ALG, SLH_ALG } from './pq-receipt.mjs';
import { messageFor, parsePayment, parseBinding, recordedVerdictHolds, paymentAmountDetail } from './pq-attest.mjs';
import { entryHash } from './vop-ledger.mjs';

const PQ_SAFE = new Set(['sha256', 'ml-dsa', 'slh-dsa']);
export const survivesQDay = (row) => row.rests_on.every((r) => PQ_SAFE.has(r));

/**
 * receipt: the GET /api/pq/receipt/:tx body. keys: { ml_b64, slh_b64, pin_ml?, pin_slh? }.
 * chain(hash) -> wallet-proxy submissionStatus (optional: re-reads history now). ledgerEntry: the stored ledger row (optional).
 */
export async function verifyReceipt(receipt, keys, { chain = null, ledgerEntry = null, books = ['<13172,0>', '<13173,0>', '<13150,0>'] } = {}) {
  const rows = [];
  const row = (ok, label, rests_on, detail = '') => rows.push({ ok: !!ok, label, rests_on, detail });
  const r = receipt?.record;
  const sha = (b64) => createHash('sha256').update(Buffer.from(b64 ?? '', 'base64')).digest('hex');
  if (keys.pin_ml) row(sha(keys.ml_b64) === keys.pin_ml, 'ML-DSA-65 public key equals the pinned key', ['sha256'], keys.pin_ml.slice(0, 16));
  if (keys.pin_slh) row(sha(keys.slh_b64) === keys.pin_slh, 'SLH-DSA public key equals the pinned key', ['sha256'], keys.pin_slh.slice(0, 16));
  const recSha = r ? sha256Hex(canonicalJson(r)) : null;
  row(recSha && recSha === receipt.record_sha256, 'The record hashes to record_sha256', ['sha256'], recSha?.slice(0, 16));
  row(r?.pq_keys_sha256?.ml_dsa_65 === sha(keys.ml_b64) && (!keys.slh_b64 || r?.pq_keys_sha256?.slh_dsa_sha2_128f === sha(keys.slh_b64)), 'The record names these exact PQ keys', ['sha256']);
  const pinOf = (of) => r?.history_pins?.find((p) => p.of === of)?.block_hash ?? null;
  const expectMsg = r ? messageFor({ record_sha256: recSha, seq: receipt.ledger?.seq, payBlock: pinOf('payment'), bindBlock: pinOf('payee_binding') }) : null;
  row(expectMsg && expectMsg === receipt.message, 'The signed message is PVOPQ2 | record | ledger seq | payment block | binding block', ['sha256'], receipt.message?.slice(0, 30));
  const ml = receipt.signatures?.find((s) => s.alg === PQ_ALG);
  const slh = receipt.signatures?.find((s) => s.alg === SLH_ALG);
  row(ml && verifyOne(ml, receipt.message, keys.ml_b64), 'ML-DSA-65 (FIPS 204, lattice) signature verifies', ['ml-dsa']);
  row(slh && keys.slh_b64 && verifyOne(slh, receipt.message, keys.slh_b64), 'SLH-DSA-SHA2-128f (FIPS 205, hash-based) signature verifies', ['slh-dsa']);
  if (ledgerEntry) {
    const okLink = ledgerEntry.entry?.kind === 'pq_attest' && ledgerEntry.entry?.record_sha256 === recSha && ledgerEntry.seq === receipt.ledger?.seq
      && entryHash(ledgerEntry.seq, ledgerEntry.prev, ledgerEntry.entry) === ledgerEntry.hash && ledgerEntry.hash === receipt.ledger?.entry_hash;
    row(okLink, 'The record is in the hash-chained verdict ledger at that seq', ['sha256'], `seq ${ledgerEntry.seq}`);
  }
  if (chain && r) {
    const ps = await chain(r.payment.tx).catch(() => null);
    const pay = parsePayment(ps, books);
    row(ps?.blockHashes?.[0] === pinOf('payment'), 'Chain today: the payment is still in the pinned block', ['sha256', 'concordium-history'], pinOf('payment')?.slice(0, 16));
    row(pay && pay.payee === r.payment.payee && pay.amount_micro === r.payment.amount_micro && pay.book === r.payment.book, 'Chain today: same payment, payee and amount', ['ed25519', 'concordium-history'], paymentAmountDetail(pay));
    if (r.payee_binding) {
      const bs = await chain(r.payee_binding.tx).catch(() => null);
      const b = parseBinding(bs, { payee: r.payment.payee, book: r.payment.book, proofAnchor: r.verdict.proof_anchor });
      row(bs?.blockHashes?.[0] === pinOf('payee_binding'), 'Chain today: the payee binding is still in the pinned block', ['sha256', 'concordium-history'], pinOf('payee_binding')?.slice(0, 16));
      row(b?.proof_anchor && b.proof_anchor === r.verdict.proof_anchor, 'The payee signed accept_payee carrying this proof_anchor', ['ed25519'], r.verdict.proof_anchor?.slice(0, 16));
    }
  }
  row(recordedVerdictHolds(r?.verdict), `Verdict the agent acted on: ${r?.verdict?.verdict} (${r?.verdict?.source})`, ['zk-discrete-log', 'sha256'], r?.verdict?.verified_name ?? r?.verdict?.invoice_name ?? '');
  return { ok: rows.every((x) => x.ok), rows, q_day: rows.map((x) => ({ ...x, survives: survivesQDay(x) })) };
}
