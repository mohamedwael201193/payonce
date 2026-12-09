// payonce-pq-verify: verify PayOnce's post-quantum evidence yourself, without trusting PayOnce's server.
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
// Concordium TESTNET. Formats: PVOPQ1 (ledger head), PVOPQ2 (payee-proof record), PVOK1 (key anchor),
// PVOPB1 (payee PQ-key binding), PVOPC1 (PQ challenge-response), PVOR1 (ledger chain_repair). Spec: PQ_SPEC.md in the PayOnce repo.
// Honest scope: these are post-quantum signed RECORDS. Concordium transfers are Ed25519 signed; nothing here makes a
// payment itself post-quantum signed.
import { createHash } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_128f } from '@noble/post-quantum/slh-dsa.js';

export const DEFAULT_API = 'https://payonce-api-n98a.onrender.com';
export const WALLET_PROXY = 'https://wallet-proxy.testnet.concordium.com';
/** PayOnce's published PQ key fingerprints, anchored on testnet in registerData tx PINS.key_anchor_tx (PVOK1). */
export const PINS = Object.freeze({
  ml_dsa_65: 'f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985',
  slh_dsa_sha2_128f: '3b947c319a9f673f2ac858624e4da9335c64c460e33306765c0b45c6dcbf7759',
  key_anchor_tx: '498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984',
});
export const BOOKS = ['<13172,0>', '<13173,0>', '<13150,0>'];
export const ML_ALG = 'ML-DSA-65';
export const SLH_ALG = 'SLH-DSA-SHA2-128f';

const enc = (s) => new TextEncoder().encode(s);
const b64 = (s) => new Uint8Array(Buffer.from(String(s ?? ''), 'base64'));
export const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');
const shaB64 = (s) => sha256Hex(Buffer.from(String(s ?? ''), 'base64'));
const HEX64 = /^[0-9a-f]{64}$/;
const bookStr = (a) => (a && a.index != null ? `<${a.index},${a.subindex ?? 0}>` : null);

/** Stable JSON: object keys sorted recursively, bigints as strings (same as the PayOnce API). */
export function canonicalJson(value) {
  const norm = (v) => {
    if (typeof v === 'bigint') return v.toString();
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === 'object' && typeof v.toJSON === 'function' && !(v instanceof Date)) return norm(v.toJSON());
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm(v[k])]));
    return v;
  };
  return JSON.stringify(norm(value));
}
export const entryHash = (seq, prev, entry) => sha256Hex(`PVOPL1|${seq}|${prev}|${canonicalJson(entry)}`);
export const headMessage = ({ seq, hash, anchor_tx = null }) => `PVOPQ1|${Number(seq)}|${String(hash).toLowerCase()}|${anchor_tx ? String(anchor_tx).toLowerCase() : '-'}`;
export const recordMessage = ({ record_sha256, seq, payBlock, bindBlock }) => `PVOPQ2|${record_sha256}|${seq}|${payBlock}|${bindBlock ?? '-'}`;
export const keyAnchorHex = (mlSha = PINS.ml_dsa_65, slhSha = PINS.slh_dsa_sha2_128f) => Buffer.concat([Buffer.from('PVOK1'), Buffer.from(mlSha, 'hex'), Buffer.from(slhSha, 'hex')]).toString('hex');
export const bindAnchorHex = (statement) => Buffer.concat([Buffer.from('PVOPB1'), Buffer.from(sha256Hex(Buffer.from(statement)), 'hex')]).toString('hex');

export function verifySig(alg, signatureB64, message, publicKeyB64) {
  try {
    const impl = alg === ML_ALG ? ml_dsa65 : alg === SLH_ALG ? slh_dsa_sha2_128f : null;
    return !!impl && impl.verify(b64(signatureB64), enc(message), b64(publicKeyB64));
  } catch { return false; }
}

const PQ_SAFE = new Set(['sha256', 'ml-dsa', 'slh-dsa']);
export const survivesQDay = (row) => row.rests_on.every((r) => PQ_SAFE.has(r));
const finish = (rows) => ({ ok: rows.every((x) => x.ok), passed: rows.filter((x) => x.ok).length, total: rows.length, rows: rows.map((x) => ({ ...x, survives_q_day: survivesQDay(x) })) });
const rower = (rows) => (ok, label, rests_on, detail = '') => rows.push({ ok: !!ok, label, rests_on, detail });

/** Decode a wallet-proxy memo (hex of UTF-8, or already plain) that names a PayOnce payable. */
export function memoText(memo) {
  if (typeof memo !== 'string' || !memo) return '';
  if (/payable:/.test(memo)) return memo;
  if (/^[0-9a-fA-F]+$/.test(memo) && memo.length % 2 === 0) {
    try {
      const s = Buffer.from(memo, 'hex').toString('utf8');
      if (/payable:/.test(s)) return s;
    } catch { /* not UTF-8 hex */ }
  }
  return memo;
}

/** Parse a wallet-proxy submissionStatus of a PayOnce payment: pay_ccd on a book, or a CIS-2 / EUDemo transfer whose memo names a payable. */
export function parsePayment(ws, books = BOOKS) {
  if (!ws || ws.status !== 'finalized' || ws.outcome !== 'success') return null;
  const trace = Array.isArray(ws.trace) ? ws.trace : [];
  const pay = trace.find((t) => t.type === 'updated' && String(t.receiveName ?? '').endsWith('.pay_ccd') && books.includes(bookStr(t.address)));
  if (pay) {
    const book = bookStr(pay.address);
    const tr = trace.find((t) => t.type === 'transferred' && bookStr(t.from) === book && typeof t.to === 'string');
    if (!tr) return null;
    return { tx: ws.transactionHash ?? null, block_hash: ws.blockHashes?.[0] ?? null, book, payer: ws.sender ?? null, payee: tr.to, amount_micro: String(tr.amount) };
  }
  const token = String(ws.tokenId ?? '').trim();
  if (!token || typeof ws.to !== 'string') return null;
  const named = String(memoText(ws.memo)).match(/payable:([1-9A-HJ-NP-Za-km-z]{50,60}):(\d+)/);
  if (!named) return null;
  const amt = ws.tokenAmount;
  const amount_micro = amt && typeof amt === 'object' && amt.value != null ? String(amt.value) : (amt == null ? '' : String(amt));
  if (!amount_micro) return null;
  return {
    tx: ws.transactionHash ?? null, block_hash: ws.blockHashes?.[0] ?? null, book: null,
    payer: ws.sender ?? null, payee: ws.to, amount_micro, token_id: token, payable_id: named[2], seller: named[1],
  };
}

const VOP_VERDICTS = new Set(['MATCH', 'CLOSE_MATCH', 'NO_MATCH', 'UNVERIFIED']);
/** The recorded VoP verdict is well-formed. MATCH still requires a verified name; UNVERIFIED is an honest recorded outcome (e.g. a lab invoice with no legal name and no name proof). */
export function recordedVerdictHolds(v) {
  if (!v || !VOP_VERDICTS.has(v.verdict)) return false;
  if (v.verdict === 'MATCH') return !!v.verified_name;
  return true;
}

export function paymentAmountDetail(pay) {
  if (!pay) return 'not found';
  const unit = pay.token_id ? pay.token_id : 'µCCD';
  return `${pay.amount_micro} ${unit} -> ${String(pay.payee).slice(0, 8)}…`;
}
/** Parse the payee's own accept_payee carrying proofAnchor. */
export function parseBinding(ws, { payee, book, proofAnchor }) {
  if (!ws || ws.status !== 'finalized' || ws.outcome !== 'success' || ws.sender !== payee) return null;
  const t = (ws.trace ?? []).find((x) => x.type === 'updated' && String(x.receiveName ?? '').endsWith('.accept_payee') && bookStr(x.address) === book);
  if (!t) return null;
  const anchor = String(proofAnchor ?? '').toLowerCase();
  return { tx: ws.transactionHash ?? null, block_hash: ws.blockHashes?.[0] ?? null, proof_anchor: HEX64.test(anchor) && String(t.message ?? '').toLowerCase().includes(anchor) ? anchor : null };
}

/**
 * Verify a PVOPQ2 payee-proof receipt (GET /api/pq/receipt/:tx).
 * keys: { ml_b64, slh_b64, pin_ml = PINS.ml_dsa_65, pin_slh = PINS.slh_dsa_sha2_128f }
 * opts: { chain(txHash) -> wallet-proxy submissionStatus (optional), ledgerEntry (optional), books }
 */
export async function verifyReceipt(receipt, keys, { chain = null, ledgerEntry = null, books = BOOKS } = {}) {
  const rows = []; const row = rower(rows);
  const r = receipt?.record;
  const pinMl = keys.pin_ml ?? PINS.ml_dsa_65; const pinSlh = keys.pin_slh ?? PINS.slh_dsa_sha2_128f;
  row(shaB64(keys.ml_b64) === pinMl, 'ML-DSA-65 public key equals the pinned key', ['sha256'], pinMl.slice(0, 16));
  row(shaB64(keys.slh_b64) === pinSlh, 'SLH-DSA public key equals the pinned key', ['sha256'], pinSlh.slice(0, 16));
  const recSha = r ? sha256Hex(canonicalJson(r)) : null;
  row(recSha && recSha === receipt.record_sha256, 'The record hashes to record_sha256', ['sha256'], recSha?.slice(0, 16));
  row(r?.pq_keys_sha256?.ml_dsa_65 === shaB64(keys.ml_b64) && r?.pq_keys_sha256?.slh_dsa_sha2_128f === shaB64(keys.slh_b64), 'The record names these exact PQ keys', ['sha256']);
  const pinOf = (of) => r?.history_pins?.find((p) => p.of === of)?.block_hash ?? null;
  const expect = r ? recordMessage({ record_sha256: recSha, seq: receipt.ledger?.seq, payBlock: pinOf('payment'), bindBlock: pinOf('payee_binding') }) : null;
  row(expect && expect === receipt.message, 'The signed message is PVOPQ2 | record | ledger seq | payment block | binding block', ['sha256'], String(receipt?.message ?? '').slice(0, 30));
  const ml = receipt?.signatures?.find((s) => s.alg === ML_ALG); const slh = receipt?.signatures?.find((s) => s.alg === SLH_ALG);
  row(ml && verifySig(ML_ALG, ml.signature_b64, receipt.message, keys.ml_b64), 'ML-DSA-65 (FIPS 204, lattice) signature verifies', ['ml-dsa']);
  row(slh && verifySig(SLH_ALG, slh.signature_b64, receipt.message, keys.slh_b64), 'SLH-DSA-SHA2-128f (FIPS 205, hash-based) signature verifies', ['slh-dsa']);
  if (ledgerEntry) {
    row(ledgerEntry.entry?.kind === 'pq_attest' && ledgerEntry.entry?.record_sha256 === recSha && ledgerEntry.seq === receipt.ledger?.seq
      && entryHash(ledgerEntry.seq, ledgerEntry.prev, ledgerEntry.entry) === ledgerEntry.hash && ledgerEntry.hash === receipt.ledger?.entry_hash,
    'The record is in the hash-chained verdict ledger at that seq', ['sha256'], `seq ${ledgerEntry.seq}`);
  }
  if (chain && r) {
    const ps = await chain(r.payment.tx).catch(() => null); const pay = parsePayment(ps, books);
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
  return finish(rows);
}

/**
 * Verify a PVOPB1 payee PQ-key binding (GET /api/pq/payee/:account).
 * opts.chain: wallet-proxy reader, checks the on-chain anchor. opts.walletVerify(account, statement, sig): optional,
 * e.g. web-sdk verifyMessageSignature against getAccountInfo from your own node.
 */
export async function verifyBinding(binding, { account = null, chain = null, walletVerify = null } = {}) {
  const rows = []; const row = rower(rows); const b = binding ?? {};
  const pkSha = shaB64(b.pk_b64);
  if (account) row(b.account === account, 'The binding is for the account you asked about', ['sha256'], String(account).slice(0, 10));
  row(b.v === 'PVOPB1' && pkSha === b.pk_sha256, 'The ML-DSA-65 key hashes to the bound fingerprint', ['sha256'], pkSha.slice(0, 16));
  const st = String(b.statement ?? '');
  row(st.includes('(PVOPB1)') && st.includes(`account: ${b.account}`) && st.includes(`ml-dsa-65 key sha256: ${b.pk_sha256}`), 'The statement names this account and this key', ['sha256']);
  row(sha256Hex(Buffer.from(st)) === b.statement_sha256, 'The statement hashes to statement_sha256', ['sha256'], String(b.statement_sha256 ?? '').slice(0, 16));
  row(verifySig(ML_ALG, b.pq_signature_b64, st, b.pk_b64), 'The payee’s ML-DSA-65 key signed the statement (proof of possession)', ['ml-dsa']);
  if (walletVerify) row(await Promise.resolve(walletVerify(b.account, st, b.wallet_signature)).catch(() => false), 'The payee’s Concordium wallet signed the same statement', ['ed25519']);
  if (chain) {
    const tx = b.anchor?.tx_hash; const s = tx ? await chain(tx).catch(() => null) : null;
    row(s?.status === 'finalized' && s?.outcome === 'success' && String(s?.registeredData ?? '').toLowerCase() === bindAnchorHex(st), 'The statement hash is anchored on chain (registerData PVOPB1)', ['sha256', 'concordium-history'], tx ? tx.slice(0, 12) : 'no anchor tx yet');
  }
  return finish(rows);
}

/** Verify a PVOPC1 challenge answer against a binding: proves the payee holds the bound ML-DSA key right now. */
export function verifyChallenge({ challenge, signature_b64 }, binding, { now = Date.now() } = {}) {
  const rows = []; const row = rower(rows); const p = String(challenge ?? '').split('|');
  row(p[0] === 'PVOPC1' && p[2] === binding?.account && p[3] === binding?.pk_sha256, 'The challenge names this account and its bound key', ['sha256']);
  row(Date.parse(p[5]) > now, 'The challenge has not expired', [], p[5] ?? '');
  row(verifySig(ML_ALG, signature_b64, challenge, binding?.pk_b64), 'The answer verifies with the bound ML-DSA-65 key', ['ml-dsa']);
  return finish(rows);
}

/** Verify the PQ co-signatures on a ledger head (GET /api/vop/ledger/head) and the PVOK1 key anchor. */
export async function verifyHead(head, keys, { chain = null } = {}) {
  const rows = []; const row = rower(rows);
  row(shaB64(keys.ml_b64) === (keys.pin_ml ?? PINS.ml_dsa_65), 'ML-DSA-65 public key equals the pinned key', ['sha256']);
  row(shaB64(keys.slh_b64) === (keys.pin_slh ?? PINS.slh_dsa_sha2_128f), 'SLH-DSA public key equals the pinned key', ['sha256']);
  row(head?.pq?.message && verifySig(ML_ALG, head.pq.signature_b64, head.pq.message, keys.ml_b64), 'ML-DSA-65 signature on the ledger head verifies', ['ml-dsa'], String(head?.pq?.message ?? '').slice(0, 24));
  row(head?.pq_slh?.message && verifySig(SLH_ALG, head.pq_slh.signature_b64, head.pq_slh.message, keys.slh_b64), 'SLH-DSA signature on the ledger head verifies', ['slh-dsa']);
  if (chain) {
    const s = await chain(keys.key_anchor_tx ?? PINS.key_anchor_tx).catch(() => null);
    row(s?.status === 'finalized' && String(s?.registeredData ?? '').toLowerCase() === keyAnchorHex(keys.pin_ml ?? PINS.ml_dsa_65, keys.pin_slh ?? PINS.slh_dsa_sha2_128f), 'Both key fingerprints are anchored on chain (registerData PVOK1)', ['sha256', 'concordium-history'], (keys.key_anchor_tx ?? PINS.key_anchor_tx).slice(0, 12));
  }
  return finish(rows);
}


/** PVOR1: a later, hash-chained chain_repair entry may attest one exact prev-link break. Accepted only with both pinned PQ signatures and a finalized registerData "PVOR1"+u64be(break_seq)+left_hash+right_hash. */
export const repairMessage = ({ break_seq, left_seq, left_hash, right_seq, right_hash, right_prev }) =>
  `PVOR1|${Number(break_seq)}|${Number(left_seq)}|${String(left_hash).toLowerCase()}|${Number(right_seq)}|${String(right_hash).toLowerCase()}|${String(right_prev).toLowerCase()}`;
export function repairBytesHex({ break_seq, left_hash, right_hash }) {
  const s = Buffer.alloc(8); s.writeBigUInt64BE(BigInt(break_seq));
  return Buffer.concat([Buffer.from('PVOR1'), s, Buffer.from(String(left_hash), 'hex'), Buffer.from(String(right_hash), 'hex')]).toString('hex');
}

/**
 * Verify a GET /api/vop/ledger/verify report plus the repair entries themselves.
 * entries: { [repair_seq]: ledger row } fetched independently. chain(tx) -> wallet-proxy status with registeredData.
 * An unexplained break (problems naming "prev does not link") fails. A listed repair is accepted only when both
 * pinned signatures verify and the PVOR1 anchor bytes match.
 */
export async function verifyLedger(report, keys, { chain = null, entries = {} } = {}) {
  const rows = []; const row = rower(rows);
  const pinMl = keys.pin_ml ?? PINS.ml_dsa_65; const pinSlh = keys.pin_slh ?? PINS.slh_dsa_sha2_128f;
  row(shaB64(keys.ml_b64) === pinMl, 'ML-DSA-65 public key equals the pinned key', ['sha256']);
  row(shaB64(keys.slh_b64) === pinSlh, 'SLH-DSA public key equals the pinned key', ['sha256']);
  const problems = report?.problems ?? [];
  const unexplained = problems.filter((p) => /prev does not link/.test(p));
  const repairs = report?.repairs ?? [];
  row(unexplained.length === 0, 'No unexplained prev-link break remains', ['sha256'], unexplained[0] ?? `${repairs.length} accepted PVOR1 repair(s)`);
  for (const r of repairs) {
    const rec = entries[r.repair_seq] ?? entries[String(r.repair_seq)];
    const e = rec?.entry ?? rec;
    const msg = e ? repairMessage(e) : '';
    const ml = (e?.signatures ?? []).find((x) => x.alg === ML_ALG);
    const slh = (e?.signatures ?? []).find((x) => x.alg === SLH_ALG);
    row(!!e && e.kind === 'chain_repair' && e.format === 'PVOR1' && e.message === msg, `PVOR1 repair at seq ${r.repair_seq} names break ${r.break_seq} with a well-formed message`, ['sha256']);
    row(!!ml && verifySig(ML_ALG, ml.signature_b64, msg, keys.ml_b64), `ML-DSA-65 signature on the repair for seq ${r.break_seq} verifies`, ['ml-dsa']);
    row(!!slh && verifySig(SLH_ALG, slh.signature_b64, msg, keys.slh_b64), `SLH-DSA signature on the repair for seq ${r.break_seq} verifies`, ['slh-dsa']);
    if (chain && e?.anchor_tx) {
      const s = await chain(e.anchor_tx).catch(() => null);
      const expect = repairBytesHex({ break_seq: e.break_seq, left_hash: e.left_hash, right_hash: e.right_hash });
      row(s?.status === 'finalized' && String(s?.registeredData ?? s?.dataHex ?? '').toLowerCase() === expect, `Repair anchor is finalized PVOR1 registerData for break ${r.break_seq}`, ['sha256', 'concordium-history'], String(e.anchor_tx).slice(0, 12));
    }
  }
  row((problems.length === 0) && report?.ok === true, 'The verify report has an empty problem list', ['sha256'], problems[0] ?? '');
  return finish(rows);
}

export async function checkLedger({ api = DEFAULT_API, fetchImpl = fetch } = {}) {
  const keys = await fetchKeys({ api, fetchImpl });
  const report = await getJson(`${api}/api/vop/ledger/verify`, fetchImpl);
  const entries = {};
  for (const r of report.repairs ?? []) {
    const row = (await getJson(`${api}/api/vop/ledger?from=${r.repair_seq}&limit=1`, fetchImpl)).entries?.[0] ?? null;
    if (row) entries[r.repair_seq] = row;
  }
  return { entries: report.entries ?? null, repairs: report.repairs ?? [], ...(await verifyLedger(report, keys, { chain: walletProxy(fetchImpl), entries })) };
}

// ---- network helpers (fetch PayOnce's public data; all verification above is local) ----
const getJson = async (u, f = fetch) => { const r = await f(u, { signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(`${u} -> HTTP ${r.status}`); return r.json(); };
export const walletProxy = (f = fetch) => (h) => getJson(`${WALLET_PROXY}/v0/submissionStatus/${h}`, f);
export async function fetchKeys({ api = DEFAULT_API, fetchImpl = fetch } = {}) {
  const k = await getJson(`${api}/api/pq/key`, fetchImpl);
  return { ml_b64: k.public_key_b64, slh_b64: k.slh?.public_key_b64 };
}
export async function checkReceipt({ tx = null, api = DEFAULT_API, fetchImpl = fetch, tamper = false } = {}) {
  if (!tx) tx = (await getJson(`${api}/api/pq/receipts`, fetchImpl)).items?.[0]?.tx;
  if (!tx) throw new Error('No receipts yet.');
  const keys = await fetchKeys({ api, fetchImpl });
  const receipt = await getJson(`${api}/api/pq/receipt/${tx}`, fetchImpl);
  if (tamper) receipt.record.payment.payee = receipt.record.payment.payer;
  const led = (await getJson(`${api}/api/vop/ledger?from=${receipt.ledger.seq}&limit=1`, fetchImpl)).entries?.[0] ?? null;
  return { tx, ...(await verifyReceipt(receipt, keys, { chain: walletProxy(fetchImpl), ledgerEntry: led })) };
}
export async function checkBinding({ account, api = DEFAULT_API, fetchImpl = fetch } = {}) {
  const b = await getJson(`${api}/api/pq/payee/${account}`, fetchImpl);
  return { account, pk_sha256: b.pk_sha256, anchor_tx: b.anchor?.tx_hash ?? null, ...(await verifyBinding(b, { account, chain: walletProxy(fetchImpl) })) };
}
export async function checkHead({ api = DEFAULT_API, fetchImpl = fetch } = {}) {
  const keys = await fetchKeys({ api, fetchImpl });
  const head = await getJson(`${api}/api/vop/ledger/head`, fetchImpl);
  return { seq: head.head?.seq ?? null, ...(await verifyHead(head, keys, { chain: walletProxy(fetchImpl) })) };
}

/**
 * Agent-side enforcement (PayOnce PQ Bridge policy): call before paying. Refuses unless the payee has a valid PVOPB1
 * binding anchored on chain AND (if answerChallenge is given) answers a fresh PVOPC1 challenge with the bound key.
 * answerChallenge(challengeString) -> signature_b64 is normally the payee's own endpoint; PayOnce relays via the API.
 * Returns { allow, reason, binding, challenge }.
 */
export async function requirePqAttestation({ account, api = DEFAULT_API, fetchImpl = fetch, answerChallenge = null } = {}) {
  let binding;
  try { binding = await checkBinding({ account, api, fetchImpl }); } catch (e) { return { allow: false, reason: `no PQ binding for ${account} (${String(e?.message ?? e).slice(0, 80)})` }; }
  if (!binding.ok) return { allow: false, reason: 'PQ binding does not verify', binding };
  if (!answerChallenge) return { allow: true, reason: 'PQ binding verified and anchored on chain', binding };
  const b = await getJson(`${api}/api/pq/payee/${account}`, fetchImpl);
  const c = await (await fetchImpl(`${api}/api/pq/challenge`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account }) })).json();
  const signature_b64 = await answerChallenge(c.challenge);
  const v = verifyChallenge({ challenge: c.challenge, signature_b64 }, b);
  return { allow: v.ok, reason: v.ok ? 'PQ binding verified and payee answered a fresh ML-DSA-65 challenge' : 'PQ challenge answer failed', binding, challenge: v };
}

// ---- PVOXB1 cross-chain payee address binding (optional): an EVM (EIP-191) or Solana (ed25519) address bound to a Concordium payee by BOTH keys, anchored on Concordium. ----

const sha = (b) => createHash('sha256').update(b).digest('hex');
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{50}$/;
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export const CHAINS = ['evm', 'solana'];

export class XBindError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

export function b58decode(s) {
  let n = 0n; for (const ch of String(s)) { const i = B58.indexOf(ch); if (i < 0) throw new Error('bad base58'); n = n * 58n + BigInt(i); }
  let hex = n.toString(16); if (hex.length % 2) hex = '0' + hex;
  const lead = (String(s).match(/^1*/)?.[0] ?? '').length;
  return Buffer.concat([Buffer.alloc(lead), n === 0n ? Buffer.alloc(0) : Buffer.from(hex, 'hex')]);
}
export function b58encode(buf) {
  let n = BigInt('0x' + (Buffer.from(buf).toString('hex') || '0')); let s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b === 0) s = '1' + s; else break; }
  return s;
}
/** EIP-55 checksum address from 20 bytes. */
export function evmAddress(bytes20) {
  const hex = Buffer.from(bytes20).toString('hex'); const h = Buffer.from(keccak_256(new TextEncoder().encode(hex))).toString('hex');
  return '0x' + [...hex].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join('');
}
export function normalizeAddress(chain, address) {
  const a = String(address ?? '').trim();
  if (chain === 'evm') { if (!/^0x[0-9a-fA-F]{40}$/.test(a)) throw new XBindError(400, 'bad_address', 'EVM address must be 0x + 40 hex characters.'); return evmAddress(Buffer.from(a.slice(2), 'hex')); }
  if (chain === 'solana') { let b; try { b = b58decode(a); } catch { b = null; } if (!b || b.length !== 32) throw new XBindError(400, 'bad_address', 'Solana address must be a base58 ed25519 public key (32 bytes).'); return a; }
  throw new XBindError(400, 'bad_chain', `chain must be one of ${CHAINS.join(', ')}.`);
}

export function xbindStatement({ account, chain, address, nonce, issuedAt, network = 'testnet' }) {
  return `PayOnce cross-chain payee address (PVOXB1)\nnetwork: ${network}\naccount: ${account}\nchain: ${chain}\naddress: ${address}\nnonce: ${nonce}\nissued: ${issuedAt}`;
}
export const xbindAnchorHex = (statement) => Buffer.concat([Buffer.from('PVOXB1'), Buffer.from(sha(Buffer.from(statement)), 'hex')]).toString('hex');

const sigBytes = (s) => { const t = String(s ?? '').trim(); if (/^(0x)?[0-9a-fA-F]+$/.test(t)) return Buffer.from(t.replace(/^0x/, ''), 'hex'); try { return Buffer.from(t, 'base64'); } catch { return Buffer.alloc(0); } };

/** Verify the FOREIGN key's signature over the statement. Pure and offline: anyone can re-run it. */
export function verifyForeign(chain, address, statement, signature) {
  try {
    const msg = new TextEncoder().encode(statement);
    if (chain === 'evm') {
      const sig = sigBytes(signature); if (sig.length !== 65) return false;
      const v = sig[64] >= 27 ? sig[64] - 27 : sig[64]; if (v !== 0 && v !== 1) return false;
      const digest = keccak_256(Buffer.concat([Buffer.from(`\x19Ethereum Signed Message:\n${msg.length}`), Buffer.from(msg)]));
      const pub = secp256k1.recoverPublicKey(Buffer.concat([Buffer.from([v]), sig.subarray(0, 64)]), digest, { prehash: false });
      const raw = secp256k1.Point.fromBytes(pub).toBytes(false).subarray(1);
      return evmAddress(Buffer.from(keccak_256(raw)).subarray(12)) === normalizeAddress('evm', address);
    }
    if (chain === 'solana') {
      let sig = sigBytes(signature); if (sig.length !== 64) { try { sig = b58decode(String(signature)); } catch { return false; } }
      return sig.length === 64 && ed25519.verify(sig, msg, b58decode(address));
    }
  } catch { /* fall through */ }
  return false;
}

/** Re-check a PVOXB1 binding from the public binding record: statement names both accounts, the foreign key's signature verifies offline, the statement hash is anchored on Concordium. */
export async function verifyXBinding(record, { account = null, chain = null, chainStatus = null } = {}) {
  const rows = [];
  const row = (ok, label, rests_on, detail) => rows.push({ ok: !!ok, label, rests_on, ...(detail ? { detail } : {}) });
  const b = record ?? {};
  const st = String(b.statement ?? '');
  row(b.v === 'PVOXB1' && (!account || b.account === account) && (!chain || b.chain === chain) && st.includes(`account: ${b.account}`) && st.includes(`address: ${b.address}`) && st.includes(`chain: ${b.chain}`) && sha256Hex(Buffer.from(st)) === b.statement_sha256, 'Statement (PVOXB1) names this Concordium account and this foreign address, and hashes to its fingerprint', ['sha256'], b.address);
  row(verifyForeign(b.chain, b.address, st, b.foreign_signature), `${b.chain === 'evm' ? 'EVM (secp256k1, EIP-191 personal_sign)' : 'Solana (ed25519)'} signature over the statement verifies for the foreign address (offline)`, [b.chain === 'evm' ? 'secp256k1' : 'ed25519']);
  const s = chainStatus && b.anchor?.tx_hash ? await chainStatus(b.anchor.tx_hash).catch(() => null) : null;
  row(s?.status === 'finalized' && (s?.outcome === undefined || s?.outcome === 'success') && String(s?.registeredData ?? '').toLowerCase() === xbindAnchorHex(st), 'Statement hash anchored on Concordium (registerData "PVOXB1" + sha256(statement))', ['sha256', 'concordium-history'], b.anchor?.tx_hash ?? null);
  return { ok: rows.every((r) => r.ok), total: rows.length, passed: rows.filter((r) => r.ok).length, account: b.account, chain: b.chain, address: b.address, anchor_tx: b.anchor?.tx_hash ?? null, rows, limits: 'Binds two identities; not a bridge and moves no funds. The foreign-key signature (secp256k1 / ed25519) is not post-quantum. The Concordium wallet co-signature was checked by the server against the account keys at bind time.' };
}
export async function checkXBinding({ account, chain = 'evm', api = DEFAULT_API, fetchImpl = fetch } = {}) {
  if (!['evm', 'solana'].includes(chain)) throw new Error('chain must be evm or solana');
  const r = await fetchImpl(`${api}/api/xchain/bind-record/${account}/${chain}`, { signal: AbortSignal.timeout(60_000) });
  if (r.status === 404) return { ok: false, total: 0, passed: 0, account, chain, rows: [], not_bound: true };
  if (!r.ok) throw new Error(`xchain record -> HTTP ${r.status}`);
  return verifyXBinding(await r.json(), { account, chain, chainStatus: walletProxy(fetchImpl) });
}

// CPQR-1 (Concordium PQ Release): hash-based post-quantum release authorization for Concordium vaults.
// Reference implementation by PayOnce, built by devmo. Spec: docs/CPQR-1.md.
export * as concordiumPqRelease from './cpqr.mjs';
export * as historyWitness from './history.mjs';
export * as concordiumPqReleaseTools from './cpqr-tools.mjs';
