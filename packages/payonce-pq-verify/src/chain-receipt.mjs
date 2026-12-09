// PCR1 — PayOnce chain receipt, version 1.
//
// A receipt anyone can rebuild from public chain data alone: the payment transaction as a Concordium
// node (getBlockItemStatus) or the Concordium wallet-proxy (submissionStatus) reports it. Both views
// normalise to the same object, so a browser, the CLI and this API derive the same receipt_hash:
//
//   receipt_hash = sha256( canonical JSON of the PCR1 object: keys sorted, no spaces )
//
// The hash is anchored with one registerData transaction (100 bytes):
//   "PCR1" (4) ‖ receipt_hash (32) ‖ payment tx hash (32) ‖ previous PCR1 anchor tx (32, zeros for the first)
// so every anchor names its payment and the anchor before it: anyone can walk the chain of receipts on a
// node without asking PayOnce anything. The attack set and each attack run are anchored the same way:
//   "PAS1" ‖ sha256(attack set)                      (before the run)
//   "PAR1" ‖ sha256(attack set) ‖ sha256(row hashes) (after the run)
// `held_micro` is what the contract kept: the amount sent in minus what it paid out in the same transaction.
import { createHash } from 'node:crypto';

export const PCR1 = 'PCR1';
export const ZERO32 = '0'.repeat(64);
const HEX64 = /^[0-9a-f]{64}$/;

export function canonicalJson(v) {
  const norm = (x) => {
    if (Array.isArray(x)) return x.map(norm);
    if (x && typeof x === 'object') return Object.fromEntries(Object.keys(x).sort().map((k) => [k, norm(x[k])]));
    return x;
  };
  return JSON.stringify(norm(v));
}
export const sha256Hex = (s) => createHash('sha256').update(typeof s === 'string' ? Buffer.from(s, 'utf8') : s).digest('hex');
export const receiptHash = (r) => sha256Hex(canonicalJson(r));

const addrStr = (a) => (a && typeof a === 'object' && a.index != null ? `<${a.index},${a.subindex ?? 0}>` : null);
const acct = (a) => (typeof a === 'string' ? a : a && typeof a === 'object' && typeof a.address === 'string' ? a.address : null);
const big = (x) => BigInt(String(x ?? '0'));

function finish({ tx, block_hash, sender, sponsor, kind, contract, entrypoint, amount, payouts }) {
  const paid = payouts.reduce((s, p) => s + big(p.amount_micro), 0n);
  const held = kind === 'contract' ? big(amount) - paid : 0n;
  return {
    v: PCR1, network: 'testnet', tx: String(tx).toLowerCase(), block_hash: String(block_hash).toLowerCase(), sender, sponsor: sponsor ?? null,
    kind, contract: contract ?? null, entrypoint: entrypoint ?? null, amount_micro: String(big(amount)),
    payouts: payouts.map((p) => ({ to: p.to, amount_micro: String(big(p.amount_micro)) })), held_micro: String(held),
  };
}

/** From a node getBlockItemStatus (bigints already turned into strings). Null unless a finalized, successful CCD payment. */
export function fromNode(status, txHash) {
  if (status?.status !== 'finalized') return null;
  const o = status.outcome ?? {}; const s = o.summary ?? {};
  if (s.type !== 'accountTransaction' || s.rejectReason || s.failureKind) return null;
  const sponsor = s.sponsor?.sponsor ?? null;
  const base = { tx: txHash ?? s.hash, block_hash: o.blockHash, sender: s.sender, sponsor };
  if (s.transactionType === 'transfer' || s.transactionType === 'transferWithMemo') {
    const t = s.transfer ?? s.transferWithMemo ?? s;
    return finish({ ...base, kind: 'transfer', amount: t.amount, payouts: [{ to: acct(t.to), amount_micro: t.amount }] });
  }
  if (s.transactionType === 'update') {
    const ev = Array.isArray(s.events) ? s.events : [];
    const top = ev.find((e) => e.tag === 'Updated' && (e.instigator?.type === 'AddressAccount') && acct(e.instigator.address) === s.sender);
    if (!top) return null;
    const c = addrStr(top.address);
    const payouts = ev.filter((e) => e.tag === 'Transferred' && addrStr(e.from) === c).map((e) => ({ to: acct(e.to), amount_micro: e.amount }));
    return finish({ ...base, kind: 'contract', contract: c, entrypoint: top.receiveName, amount: top.amount, payouts });
  }
  return null;
}

/** From a wallet-proxy /v0/submissionStatus/<tx> body. Same object as fromNode for the same transaction. */
export function fromWalletProxy(ws, txHash) {
  if (ws?.status !== 'finalized' || ws.outcome !== 'success') return null;
  const block = Array.isArray(ws.blockHashes) ? ws.blockHashes[0] : null;
  if (!block) return null;
  const sponsor = ws.sponsor?.sponsor ?? null;
  const base = { tx: txHash ?? ws.transactionHash, block_hash: block, sender: ws.sender, sponsor };
  const trace = Array.isArray(ws.trace) ? ws.trace : null;
  if (!trace && typeof ws.to === 'string' && ws.amount != null) return finish({ ...base, kind: 'transfer', amount: ws.amount, payouts: [{ to: ws.to, amount_micro: ws.amount }] });
  if (!trace) return null;
  const top = trace.find((e) => e.type === 'updated' && e.instigator?.type === 'AddressAccount' && acct(e.instigator.address) === ws.sender);
  if (!top) return null;
  const c = addrStr(top.address);
  const payouts = trace.filter((e) => e.type === 'transferred' && addrStr(e.from) === c).map((e) => ({ to: acct(e.to), amount_micro: e.amount }));
  return finish({ ...base, kind: 'contract', contract: c, entrypoint: top.receiveName, amount: top.amount, payouts });
}

const asciiHex = (s) => Buffer.from(s, 'ascii').toString('hex');
export function pcr1Bytes(receiptHashHex, paymentTx, prevAnchorTx) {
  for (const h of [receiptHashHex, paymentTx]) if (!HEX64.test(String(h))) throw new Error('PCR1 needs 64-hex hashes');
  const prev = prevAnchorTx && HEX64.test(prevAnchorTx) ? prevAnchorTx : ZERO32;
  return asciiHex('PCR1') + receiptHashHex + paymentTx.toLowerCase() + prev;
}
export const pasBytes = (setHash) => asciiHex('PAS1') + setHash;
export const parBytes = (setHash, rowsRoot) => asciiHex('PAR1') + setHash + rowsRoot;

/** Decode registered data of a PayOnce proof anchor (PCR1 / PAS1 / PAR1). Null for anything else. */
export function decodeAnchor(dataHex) {
  const h = String(dataHex ?? '').toLowerCase();
  const tag = Buffer.from(h.slice(0, 8), 'hex').toString('ascii');
  if (tag === 'PCR1' && h.length === 8 + 64 * 3) {
    const prev = h.slice(136, 200);
    return { tag, receipt_hash: h.slice(8, 72), payment_tx: h.slice(72, 136), prev_anchor_tx: prev === ZERO32 ? null : prev };
  }
  if (tag === 'PAS1' && h.length === 8 + 64) return { tag, set_sha256: h.slice(8, 72) };
  if (tag === 'PAR1' && h.length === 8 + 128) return { tag, set_sha256: h.slice(8, 72), rows_root: h.slice(72, 136) };
  return null;
}

/** One row of an attack run, hashed: what was tried, what the chain answered, and what a badge check alone would have done. */
export const rowHash = (setHash, row) => sha256Hex(canonicalJson({ set: setHash, id: row.id, expected: row.expected, got: row.got, refused: row.refused, pass: row.pass, badge_only: row.badge_only }));
/** Root over the ordered row hashes: sha256 of their concatenated bytes. */
export const rowsRoot = (hashes) => sha256Hex(Buffer.concat(hashes.map((h) => Buffer.from(h, 'hex'))));
