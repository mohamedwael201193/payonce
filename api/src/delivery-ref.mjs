// Delivery/receipt reference tied to a payment (R22). Testnet.
//
// A payer attaches the SHA-256 of a delivery note or receipt to ONE finalized PayOnce payment. Only the account that
// signed that payment can write it: the payer's Concordium wallet signs a plain-text message naming the payment tx and
// the delivery hash, and the server checks the signature against the payer's keys on chain (the same check as the
// wallet-signed approvals, G11).
//
//   message = "PayOnce delivery reference v1 (Concordium testnet)\nPayment tx: <tx>\nPayer: <payer>\nDelivery hash: <sha256>"
//
// Anti-spam: one reference per payment tx (a second, different hash for the same payment is refused), so the number of
// ledger entries is bounded by the number of real payments. The entry is appended to the hash-chained verdict ledger
// (kind 'delivery_ref'); it does not trigger an anchor of its own, it is covered by the next scheduled head anchor.
import { verifyMessageSignature } from '@concordium/web-sdk';
import { canonicalJson, sha256Hex } from './vop.mjs';

const HEX64 = /^[0-9a-f]{64}$/;
export const DELIVERY_NS = 'delivery_ref';

export class DeliveryRefError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export function deliveryMessage({ payment_tx, payer, delivery_hash }) {
  return [
    'PayOnce delivery reference v1 (Concordium testnet)',
    `Payment tx: ${payment_tx}`,
    `Payer: ${payer}`,
    `Delivery hash: ${delivery_hash}`,
  ].join('\n');
}

const sigOk = (sig) => sig && typeof sig === 'object' && !Array.isArray(sig)
  && Object.values(sig).every((k) => k && typeof k === 'object' && Object.values(k).every((x) => /^[0-9a-f]{128}$/i.test(String(x))));

/**
 * deps: { kv: {get, put}, ledger?: {append}, payment(tx) -> { ok, payer } | null   (finalized successful PayOnce pay_ccd),
 *         accountInfo(address) -> AccountInfo, verifySignature?(message, sig, info), now? }
 */
export function createDeliveryRefs(deps) {
  const now = deps.now ?? Date.now;
  const verifySig = deps.verifySignature ?? verifyMessageSignature;

  async function paymentOf(tx) {
    const h = String(tx ?? '').trim().toLowerCase();
    if (!HEX64.test(h)) throw new DeliveryRefError(400, 'bad_payment_tx', 'payment_tx is a 64-hex Concordium transaction hash.');
    const p = await deps.payment(h).catch(() => undefined);
    if (p === undefined) throw new DeliveryRefError(503, 'node_busy', 'The payment status could not be read right now; try again.');
    if (!p || !p.ok) throw new DeliveryRefError(404, 'not_a_payment', 'payment_tx is not a finalized, successful PayOnce payment (pay_ccd on a v3 book).');
    if (!p.payer) throw new DeliveryRefError(409, 'payer_unknown', 'The payment has no account sender.');
    return { tx: h, payer: p.payer };
  }

  const hashOf = (v) => {
    const h = String(v ?? '').trim().toLowerCase();
    if (!HEX64.test(h)) throw new DeliveryRefError(400, 'bad_delivery_hash', 'delivery_hash is the 64-hex SHA-256 of the delivery note or receipt.');
    return h;
  };

  /** Step 1: the exact text the payer's wallet signs. */
  async function message({ payment_tx, delivery_hash }) {
    const p = await paymentOf(payment_tx);
    const d = hashOf(delivery_hash);
    const existing = await deps.kv.get(DELIVERY_NS, p.tx);
    return {
      payment_tx: p.tx, payer: p.payer, delivery_hash: d,
      message: deliveryMessage({ payment_tx: p.tx, payer: p.payer, delivery_hash: d }),
      how: 'Sign `message` with the payer account in Concordium Wallet (signMessage), then POST /api/delivery-ref { payment_tx, delivery_hash, signature }.',
      ...(existing ? { existing: { delivery_hash: existing.delivery_hash, ledger: existing.ledger } } : {}),
    };
  }

  /** Step 2: verify the payer's signature and record the reference once. */
  async function submit({ payment_tx, delivery_hash, signature }) {
    const p = await paymentOf(payment_tx);
    const d = hashOf(delivery_hash);
    let sig = signature;
    if (typeof sig === 'string') { try { sig = JSON.parse(sig); } catch { throw new DeliveryRefError(400, 'bad_signature', 'signature is the wallet JSON {credIndex: {keyIndex: hex}}.'); } }
    if (!sigOk(sig)) throw new DeliveryRefError(400, 'bad_signature', 'signature is the wallet JSON {credIndex: {keyIndex: hex}}.');
    const existing = await deps.kv.get(DELIVERY_NS, p.tx);
    if (existing) {
      if (existing.delivery_hash === d) return { ...view(existing), already_recorded: true };
      throw new DeliveryRefError(409, 'already_referenced', 'This payment already has a delivery reference; one reference per payment.');
    }
    const message = deliveryMessage({ payment_tx: p.tx, payer: p.payer, delivery_hash: d });
    const info = await deps.accountInfo(p.payer);
    let ok = false;
    try { ok = await verifySig(message, sig, info); } catch { ok = false; }
    if (!ok) throw new DeliveryRefError(422, 'bad_signature', 'The signature does not verify against the keys of the account that signed this payment.');
    const signature_sha256 = sha256Hex(canonicalJson(sig));
    let ledger = null;
    if (deps.ledger) ledger = await deps.ledger.append({ kind: 'delivery_ref', payment_tx: p.tx, payer: p.payer, delivery_hash: d, signature_sha256 });
    const rec = { payment_tx: p.tx, payer: p.payer, delivery_hash: d, message, signature: sig, signature_sha256, recorded_at: new Date(now()).toISOString(), ledger: ledger ? { seq: ledger.seq, entry_hash: ledger.entry_hash } : null };
    await deps.kv.put(DELIVERY_NS, p.tx, rec);
    return view(rec);
  }

  async function get(payment_tx) {
    const h = String(payment_tx ?? '').trim().toLowerCase();
    if (!HEX64.test(h)) throw new DeliveryRefError(400, 'bad_payment_tx', 'payment_tx is a 64-hex Concordium transaction hash.');
    const rec = await deps.kv.get(DELIVERY_NS, h);
    if (!rec) return { payment_tx: h, delivery_ref: null };
    return view(rec);
  }

  function view(rec) {
    return {
      payment_tx: rec.payment_tx, payer: rec.payer,
      delivery_ref: { delivery_hash: rec.delivery_hash, recorded_at: rec.recorded_at, ledger: rec.ledger, signature_sha256: rec.signature_sha256 },
      signed_message: rec.message, signature: rec.signature,
      verify: 'Re-check: the signature verifies against the payer account keys on chain, and the payer is the sender of payment_tx. The ledger entry (kind delivery_ref) is in GET /api/vop/ledger.',
    };
  }

  return { message, submit, get };
}
