// Post-quantum signed payee records (PVOPQ2). Testnet.
//
// Concordium's roadmap (PQC Attestation Layer, Jan 2027; CTO AMA 26 Nov 2026) has validators sign post-quantum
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

/** Parse a wallet-proxy submissionStatus of a PayOnce payment (pay_ccd on a book, or an EUDemo transfer whose memo names a payable). Returns null when it is not a successful one. */
/** The payable id a pay_ccd transaction paid: the last 8 bytes (u64 LE) of its 40-byte parameter (seller account + id). */
export function payableIdOfPayment(ws) {
  const t = (Array.isArray(ws?.trace) ? ws.trace : []).find((x) => x.type === 'updated' && String(x.receiveName ?? '').endsWith('.pay_ccd'));
  const hex = String(t?.message ?? '');
  if (!/^[0-9a-f]{80}$/i.test(hex)) return null;
  return Buffer.from(hex.slice(64), 'hex').readBigUInt64LE(0).toString();
}

export function parsePayment(ws, books) {
  if (!ws || ws.status !== 'finalized' || ws.outcome !== 'success') return null;
  const trace = Array.isArray(ws.trace) ? ws.trace : [];
  const pay = trace.find((t) => t.type === 'updated' && String(t.receiveName ?? '').endsWith('.pay_ccd') && books.includes(bookStr(t.address)));
  if (pay) {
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
  const token = String(ws.tokenId ?? '').trim();
  if (!token || typeof ws.to !== 'string') return null;
  const named = String(memoText(ws.memo)).match(/payable:([1-9A-HJ-NP-Za-km-z]{50,60}):(\d+)/);
  if (!named) return null;
  const amt = ws.tokenAmount;
  const amount_micro = amt && typeof amt === 'object' && amt.value != null ? String(amt.value) : (amt == null ? '' : String(amt));
  if (!amount_micro) return null;
  return {
    tx: ws.transactionHash ?? null, block_hash: ws.blockHashes?.[0] ?? null,
    book: null, entrypoint: 'token_transfer',
    payer: ws.sender ?? null, payee: ws.to, amount_micro,
    token_id: token, payable_id: named[2], seller: named[1],
    registry_call: null, sponsored: !!ws.sponsor,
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


const VOP_VERDICTS = new Set(['MATCH', 'CLOSE_MATCH', 'NO_MATCH', 'UNVERIFIED']);
/** The recorded VoP verdict is well-formed. MATCH still requires a verified name; UNVERIFIED is an honest recorded outcome. */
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
export function isFallbackRecord(r) {
  const v = r?.record?.verdict;
  return v?.name_source === 'invoice_fallback' || String(v?.invoice_name ?? '').trim().toLowerCase() === 'invoice payee';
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

  async function get(tx, { record, seq } = {}) {
    const h = String(tx ?? '').toLowerCase();
    if (!HEX64.test(h)) throw new PqAttestError(400, 'bad_tx', 'payment_tx must be a 64-hex transaction hash.');
    const current = await deps.kv.get('pq_attest', h);
    const wantSha = record ? String(record).toLowerCase() : null;
    const wantSeq = seq != null && seq !== '' ? Number(seq) : null;
    if (wantSha && !HEX64.test(wantSha)) throw new PqAttestError(400, 'bad_record', 'record must be a 64-hex record sha256.');
    if (wantSeq != null && !Number.isFinite(wantSeq)) throw new PqAttestError(400, 'bad_seq', 'seq must be a ledger sequence number.');
    if (current && !wantSha && wantSeq == null) return current;
    if (current && ((wantSha && current.record_sha256 === wantSha) || (wantSeq != null && current.ledger?.seq === wantSeq))) return current;
    if (wantSha) {
      const prior = await deps.kv.get('pq_attest_prior', `${h}:${wantSha}`).catch(() => null);
      if (prior) return prior;
    }
    const listed = (await deps.kv.get('pq_attest_priors', h).catch(() => null))?.items ?? [];
    const hit = listed.find((x) => (wantSha && x.record_sha256 === wantSha) || (wantSeq != null && x.seq === wantSeq));
    if (hit?.record_sha256) {
      const prior = await deps.kv.get('pq_attest_prior', `${h}:${hit.record_sha256}`).catch(() => null);
      if (prior) return prior;
    }
    if (!current && !wantSha && wantSeq == null) throw new PqAttestError(404, 'no_receipt', 'No post-quantum signed record for this payment yet.');
    throw new PqAttestError(404, 'no_receipt', 'No post-quantum signed record for this payment matches that record or sequence.');
  }

  async function priors(tx) {
    const h = String(tx ?? '').toLowerCase();
    if (!HEX64.test(h)) throw new PqAttestError(400, 'bad_tx', 'payment_tx must be a 64-hex transaction hash.');
    const current = await deps.kv.get('pq_attest', h).catch(() => null);
    const items = (await deps.kv.get('pq_attest_priors', h).catch(() => null))?.items ?? [];
    return {
      tx: h,
      current: current ? { record_sha256: current.record_sha256, seq: current.ledger?.seq ?? null, supersedes: current.supersedes ?? null } : null,
      items,
    };
  }

  async function build({ payment_tx, name, check: atPayment, extra, name_source, store = true, network = 'testnet' }) {
    const net = network === 'mainnet' ? 'mainnet' : 'testnet';
    // A mainnet payment is read from the mainnet node/wallet-proxy and its book; everything else (keys, ledger, signatures) is the same service.
    const env = net === 'mainnet' ? deps.mainnet : deps;
    if (!env) throw new PqAttestError(400, 'network_unsupported', 'Mainnet records are not configured on this server.');
    const p = await deps.pq();
    if (!p?.keys) throw new PqAttestError(503, 'no_pq_key', 'The post-quantum key is not configured on this server.');
    const ws = await env.txStatus(payment_tx);
    const pay = parsePayment(ws, env.books);
    if (!pay) throw new PqAttestError(422, 'not_a_payment', 'That transaction is not a finalized, successful PayOnce payment.');
    pay.tx ??= payment_tx;
    const nm = String(name ?? '').trim().slice(0, 140);
    // A payment made through a PayOnce payment link: the link holds the verdict it was issued on (e.g. a wallet-approved Close match).
    const ctx = atPayment || net === 'mainnet' ? null : await deps.paymentContext?.(pay).catch(() => null);
    if (ctx?.check) { atPayment = ctx.check; }
    const fresh = atPayment ?? (nm ? await env.check({ payee: pay.payee, name: nm }) : (name_source === 'invoice_has_no_legal_name' ? {
      verdict: 'UNVERIFIED', payable: false, verified_name: null, verified_country: null, identity_kind: null, standin: false,
      subject: { invoice_name: null }, evidence_hash: null, checked_at: new Date(now()).toISOString(),
    } : null));
    const verdictRaw = fresh && ctx?.verdict && !ctx.check && ctx.verdict !== fresh.verdict
      ? { ...fresh, verdict: ctx.verdict, payable: ctx.verdict === 'MATCH' ? !!fresh.payable : false, subject: { ...(fresh.subject ?? {}), invoice_name: ctx.name ?? null } }
      : fresh;
    if (ctx && !atPayment && ctx.verdict) atPayment = verdictRaw;
    if (!verdictRaw) throw new PqAttestError(400, 'name_required', 'Give the invoice name the agent paid (name).');
    const proofAnchor = verdictRaw.subject?.book?.proof_anchor ?? verdictRaw.subject?.proof_anchor ?? null;
    const booksToTry = pay.book ? [pay.book] : (env.books ?? []);
    let bindTx = null, binding = null;
    for (const b of booksToTry) {
      bindTx = await env.findBindTx(pay.payee, b).catch(() => null);
      if (!bindTx) continue;
      binding = parseBinding(await env.txStatus(bindTx).catch(() => null), { payee: pay.payee, book: b, proofAnchor });
      if (binding) { binding.tx ??= bindTx; break; }
    }
    const pins = [{ of: 'payment', tx: pay.tx, block_hash: pay.block_hash }];
    if (binding) pins.push({ of: 'payee_binding', tx: binding.tx, block_hash: binding.block_hash });
    for (const [of, h] of Object.entries(extra ?? {})) {
      if (!HEX64.test(String(h ?? ''))) continue;
      const s = await env.txStatus(h).catch(() => null);
      if (s?.status === 'finalized' && s.blockHashes?.[0]) pins.push({ of, tx: h, block_hash: s.blockHashes[0] });
    }
    const info = { ml_dsa_65: p.m.publicKeyInfo(p.keys).public_key_sha256, slh_dsa_sha2_128f: p.slh ? p.m.slhPublicKeyInfo(p.slh).public_key_sha256 : null };
    const record = {
      v: PVOPQ2, network: net, attested_at: new Date(now()).toISOString(),
      payment: pay,
      payee_binding: binding,
      verdict: {
        source: atPayment ? 'at_payment' : 'at_attestation',
        invoice_name: (ctx ? verdictRaw.subject?.invoice_name : null) || nm || verdictRaw.subject?.invoice_name || null,
        ...(name_source ? { name_source } : {}),
        verdict: verdictRaw.verdict, payable: !!verdictRaw.payable,
        verified_name: verdictRaw.verified_name ?? verdictRaw.declared_name ?? null, verified_country: verdictRaw.verified_country ?? verdictRaw.declared_country ?? null,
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
      scope: SCOPE,
    };
    if (store) {
      await deps.kv.put('pq_attest', pay.tx, out);
      // The public receipts list stays a testnet list; a mainnet record is read by its transaction hash and shows up in the history root it is included in.
      if (net === 'testnet') await indexPut({ tx: pay.tx, payee: pay.payee, verdict: record.verdict.verdict, name: record.verdict.verified_name, at: record.attested_at, seq: led.seq });
    }
    deps.ledger.anchorHead({ urgent: true }).catch(() => {});
    return out;
  }

  /** Create (once) the receipt for a payment; a second call returns the stored one.
   *  supersede: 'fallback' issues a NEW record only when the stored one used the invoice_fallback name.
   *  The old record is kept at GET /api/pq/receipt/:tx?record=<sha256> and marked superseded_by; it is never rewritten. */
  async function attest({ payment_tx, name, check, extra, name_source, supersede, network } = {}) {
    const h = String(payment_tx ?? '').toLowerCase();
    if (!HEX64.test(h)) throw new PqAttestError(400, 'bad_tx', 'payment_tx must be a 64-hex transaction hash.');
    const have = await deps.kv.get('pq_attest', h).catch(() => null);
    // Also re-issued when the payment link recorded a different verdict than the stored record (the old one is kept, marked superseded).
    const linkDiffers = async () => { const c = await deps.paymentContext?.(have.record?.payment ?? {}).catch(() => null); return !!(c?.verdict && c.verdict !== have.record?.verdict?.verdict); };
    const canSupersede = supersede === 'fallback' && have && (isFallbackRecord(have) || await linkDiffers());
    if (have && !canSupersede) return { ...have, existing: true };
    const key = canSupersede ? `${h}:supersede` : h;
    if (!inflight.has(key)) {
      inflight.set(key, (async () => {
        const built = await build({ payment_tx: h, name, check, extra, name_source, store: !canSupersede, network });
        if (!canSupersede) return built;
        const prior = { ...have, superseded_by: built.record_sha256, superseded_by_seq: built.ledger?.seq ?? null, superseded_at: new Date(now()).toISOString() };
        await deps.kv.put('pq_attest_prior', `${h}:${have.record_sha256}`, prior);
        const listed = (await deps.kv.get('pq_attest_priors', h).catch(() => null))?.items ?? [];
        await deps.kv.put('pq_attest_priors', h, {
          items: [{ record_sha256: have.record_sha256, seq: have.ledger?.seq ?? null, at: have.record?.attested_at ?? null, superseded_by: built.record_sha256, url: `/api/pq/receipt/${h}?record=${have.record_sha256}` }, ...listed.filter((x) => x.record_sha256 !== have.record_sha256)],
        });
        const out = {
          ...built,
          supersedes: have.record_sha256,
          supersedes_seq: have.ledger?.seq ?? null,
          prior_url: `/api/pq/receipt/${h}?record=${have.record_sha256}`,
        };
        await indexPut({ tx: h, payee: built.record?.payment?.payee, verdict: built.record?.verdict?.verdict, name: built.record?.verdict?.verified_name, at: built.record?.attested_at, seq: built.ledger?.seq });
        await deps.kv.put('pq_attest', h, out);
        return out;
      })().finally(() => inflight.delete(key)));
    }
    return inflight.get(key);
  }

  // Listings and counts show payment records that carry the invoice's payee name; nameless records stay readable by tx.
  async function indexPut(entry) {
    for (const k of entry.name ? ['latest', 'named'] : ['latest']) {
      const idx = (await deps.kv.get('pq_attest_index', k).catch(() => null))?.items ?? [];
      await deps.kv.put('pq_attest_index', k, { items: [entry, ...idx.filter((x) => x.tx !== entry.tx)].slice(0, 200) }).catch(() => {});
    }
  }
  async function latest() {
    const named = (await deps.kv.get('pq_attest_index', 'named').catch(() => null))?.items;
    const all = (await deps.kv.get('pq_attest_index', 'latest').catch(() => null))?.items ?? [];
    const seen = new Set();
    const items = [...(named ?? []), ...all].filter((x) => x?.name && !seen.has(x.tx) && seen.add(x.tx)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    // Label each listed name by where it comes from: an identity-provider attribute (verified_name) or a name the seller
    // declared for its own account (declared_name). The signed record bytes are not changed.
    const labelled = [];
    for (const x of items) {
      const v = (await deps.kv.get('pq_attest', x.tx).catch(() => null))?.record?.verdict ?? null;
      const standin = v ? !!v.standin : null;
      labelled.push({ ...x, standin, name_field: standin === false ? 'verified_name' : 'declared_name', ...(standin === false ? { verified_name: x.name } : { declared_name: x.name }), identity_kind: v?.identity_kind ?? null, idp_index: v?.idp_index ?? null });
    }
    let pick = labelled.find((x) => x.verdict === 'MATCH' && x.standin === false) ?? null;
    if (!pick && deps.featuredTx) {
      const r = await deps.kv.get('pq_attest', deps.featuredTx).catch(() => null);
      const v = r?.record?.verdict;
      if (v?.verdict === 'MATCH' && v.standin === false) pick = { tx: deps.featuredTx, seq: r.ledger?.seq ?? null, name: v.verified_name, verdict: v.verdict, identity_kind: v.identity_kind, idp_index: v.idp_index, standin: false };
    }
    const featured = pick ? {
      tx: pick.tx, seq: pick.seq, name: pick.name, verified_name: pick.name, verdict: pick.verdict, standin: false,
      name_source: 'identity_provider', identity_kind: pick.identity_kind ?? null, idp_index: pick.idp_index ?? null,
      note: 'The payee proved this name with a Concordium ID presentation from a testnet identity provider (Test IDP Business). Test IDP (Business) is the Concordium business identity provider on testnet.',
    } : null;
    return { items: labelled, featured };
  }

  return { attest, get, priors, latest };
}

// ---- PQ key anchor: the two public-key fingerprints, once, on chain (registerData "PVOK1" + sha256(ML) + sha256(SLH)) ----
export const KEY_PREFIX = 'PVOK1';
export const keyAnchorHex = (mlSha, slhSha) => Buffer.concat([Buffer.from(KEY_PREFIX), Buffer.from(mlSha, 'hex'), Buffer.from(slhSha, 'hex')]).toString('hex');

/** deps: { kv: {get, put, putIfAbsent}, send(dataHex) -> {txHash} (notSent=true when refused before acceptance), keyHashes() -> {ml, slh} } */
export function createKeyAnchor(deps) {
  const KEY = 'v1';
  let running = null;
  async function get() { return deps.kv.get('pq_key_anchor', KEY); }
  async function ensure() {
    if (running) return running;
    running = (async () => {
      const have = await get();
      if (have && have.state !== 'failed_not_sent') return have; // sent, claimed or unknown: never resent
      const h = await deps.keyHashes();
      if (!h?.ml || !h?.slh) return null;
      const rec = { data_hex: keyAnchorHex(h.ml, h.slh), ml_dsa_65_sha256: h.ml, slh_dsa_sha2_128f_sha256: h.slh, state: 'claimed', tx_hash: null, at: new Date().toISOString() };
      if (have) await deps.kv.put('pq_key_anchor', KEY, rec);
      else if (!(await deps.kv.putIfAbsent('pq_key_anchor', KEY, rec))) return get();
      try {
        const s = await deps.send(rec.data_hex);
        const done = { ...rec, state: 'sent', tx_hash: s.txHash };
        await deps.kv.put('pq_key_anchor', KEY, done);
        return done;
      } catch (e) {
        const st = e?.notSent === true ? 'failed_not_sent' : 'unknown';
        const r2 = { ...rec, state: st, note: st === 'unknown' ? 'No answer from the node: status unknown, NOT resent.' : String(e?.message ?? e).slice(0, 160) };
        await deps.kv.put('pq_key_anchor', KEY, r2);
        return r2;
      }
    })().finally(() => { running = null; });
    return running;
  }
  return { ensure, get };
}

// ---- Sweep: attest every successful pay_ccd on the PayOnce books, whoever's wallet sent it (/claim, landing, dashboard) ----
/** deps: { attest, kv, listPayTxs() -> [hash] newest first, nameFor(payee) -> {name, source}|null, txStatus, books } */
export const SCOPE = 'The two post-quantum signatures (ML-DSA-65, SLH-DSA) cover this record. The payment and the payee binding are signed with the Concordium account keys (Ed25519); the identity proof is pinned by its proof_anchor. Signer: PayOnce, key fingerprints anchored on chain (PVOK1).';

export function createPqSweep(deps) {
  let running = null;
  async function sweep({ max = 12 } = {}) {
    if (running) return running;
    running = (async () => {
      const out = { attested: [], skipped: [], errors: [] };
      const txs = await deps.listPayTxs().catch((e) => { out.errors.push(String(e?.message ?? e).slice(0, 120)); return []; });
      for (const tx of txs) {
        if (out.attested.length >= max) break;
        if (await deps.kv.get('pq_attest', tx).catch(() => null)) continue;
        if (await deps.kv.get('pq_attest_skip', tx).catch(() => null)) continue;
        try {
          const pay = parsePayment(await deps.txStatus(tx), deps.books);
          if (!pay) { await deps.kv.put('pq_attest_skip', tx, { reason: 'not a successful PayOnce payment', at: new Date().toISOString() }); out.skipped.push(tx); continue; }
          const who = await deps.nameFor(pay.payee, { seller: pay.seller, payable_id: pay.payable_id }).catch(() => null);
          const r = await deps.attest({ payment_tx: tx, name: who?.name ?? null, name_source: who?.source ?? (who?.name ? 'payee_name' : 'invoice_has_no_legal_name'), supersede: 'fallback' });
          out.attested.push({ tx, seq: r.ledger?.seq });
        } catch (e) { out.errors.push(`${tx.slice(0, 10)}: ${String(e?.message ?? e).slice(0, 100)}`); }
      }
      return out;
    })().finally(() => { running = null; });
    return running;
  }
  /** Pay-time hook: wait for this payment to finalize, then issue its record once. Never resends anything. */
  async function watch(tx, { tries = 20, everyMs = 6000 } = {}) {
    const h = String(tx ?? '').toLowerCase(); if (!HEX64.test(h)) return null;
    for (let i = 0; i < tries; i += 1) {
      if (await deps.kv.get('pq_attest', h).catch(() => null)) return { tx: h, state: 'issued' };
      const s = await deps.txStatus(h).catch(() => null);
      if (s?.status === 'finalized') {
        const pay = parsePayment(s, deps.books); if (!pay) return { tx: h, state: 'not_a_payment' };
        const who = await deps.nameFor(pay.payee, { seller: pay.seller, payable_id: pay.payable_id }).catch(() => null);
        const r = await deps.attest({ payment_tx: h, name: who?.name ?? null, name_source: who?.source ?? (who?.name ? 'payee_name' : 'invoice_has_no_legal_name') });
        return { tx: h, state: 'issued', seq: r?.ledger?.seq ?? null };
      }
      await new Promise((r) => setTimeout(r, everyMs));
    }
    return { tx: h, state: 'pending' };
  }
  return { sweep, watch };
}

/** CCDScan: recent pay_ccd transaction hashes on a contract instance, newest first. */
export async function ccdscanPayTxs(index, { url = 'https://api-ccdscan.testnet.concordium.com/api/graphql', take = 120, fetch: f = globalThis.fetch } = {}) {
  const q = `{ contract(contractAddressIndex:${Number(index)}, contractAddressSubIndex:0){ contractEvents(skip:0, take:${take}){ items{ transactionHash event{ __typename ... on ContractUpdated { receiveName } } } } } }`;
  const r = await f(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q }), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`ccdscan ${r.status}`);
  const items = (await r.json())?.data?.contract?.contractEvents?.items ?? [];
  return [...new Set(items.filter((i) => i.event?.__typename === 'ContractUpdated' && String(i.event.receiveName ?? '').endsWith('.pay_ccd')).map((i) => String(i.transactionHash).toLowerCase()))].filter((h) => HEX64.test(h));
}
