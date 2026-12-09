// PayOnce co-signer: a dedicated Ed25519 key (separate from the payer key and from the sponsor key) signs an
// approval over each payment intent BEFORE the sponsored pay_ccd transaction is returned for signing.
// Anyone can verify an approval with the published public key: GET /api/cosign/key, POST /api/cosign/verify.
// Message = "PVOCS1\n" + canonicalJson(intent). Signature = Ed25519 over the exact UTF-8 message.
import { createHash, createPrivateKey, createPublicKey, hkdfSync, sign as edSign, verify as edVerify } from 'node:crypto';
import { AccountAddress } from '@concordium/web-sdk';
import { canonicalJson } from './vop.mjs';
import { kvGet, kvPut } from './store.mjs';

export const COSIGN_FORMAT = 'PVOCS1';
const PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const sha = (b) => createHash('sha256').update(b).digest('hex');

/** Seed for the co-sign key: COSIGNER_SEED_HEX (64 hex) or, when absent, derived from the PQ seed with its own HKDF label. */
export function cosignSeed(env = process.env) {
  const s = String(env.COSIGNER_SEED_HEX ?? '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(s)) return { seed: Buffer.from(s, 'hex'), origin: 'dedicated' };
  const pq = String(env.PQ_SEED_HEX ?? '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(pq)) return { seed: Buffer.from(hkdfSync('sha256', Buffer.from(pq, 'hex'), Buffer.from('payonce'), Buffer.from('payonce/cosigner/ed25519/v1'), 32)), origin: 'derived' };
  return null;
}

export function loadCosignKey(env = process.env) {
  const s = cosignSeed(env);
  if (!s) return null;
  const priv = createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, s.seed]), format: 'der', type: 'pkcs8' });
  const pubDer = createPublicKey(priv).export({ format: 'der', type: 'spki' });
  const raw = Buffer.from(pubDer).subarray(SPKI_PREFIX.length);
  return { priv, public_key_hex: raw.toString('hex'), key_id: sha(raw).slice(0, 16), origin: s.origin };
}

let keyCache;
export const cosignKey = () => (keyCache === undefined ? (keyCache = loadCosignKey()) : keyCache);
export const resetCosignKeyForTests = () => { keyCache = undefined; };

export const approvalMessage = (intent) => `${COSIGN_FORMAT}\n${canonicalJson(intent)}`;

/** Best effort: the payable key (seller, id) inside a pay_ccd parameter (32-byte account + u64 LE). */
export function payableKeyOf(parameterHex) {
  try {
    const b = Buffer.from(String(parameterHex ?? ''), 'hex');
    if (b.length < 40) return null;
    return { seller: AccountAddress.fromBuffer(b.subarray(0, 32)).address, payable_id: b.readBigUInt64LE(32).toString() };
  } catch { return null; }
}

/** Sign an approval over `intent`. Stored under its id and (when the payable is known) under the payable. */
/** Set by the history wiring: a new co-signer ledger entry schedules the next signed history root (debounced). */
export const cosignHooks = { onLedger: null };

export async function approveIntent(intent, { checks = [], key = cosignKey(), now = () => new Date(), kv = { put: kvPut }, ledger = null } = {}) {
  if (!key) throw Object.assign(new Error('The co-signer key is not configured.'), { code: 'cosigner_unavailable' });
  const signed_at = now().toISOString();
  const body = { ...intent, signed_at };
  const message = approvalMessage(body);
  const signature_b64 = edSign(null, Buffer.from(message), key.priv).toString('base64');
  const id = sha(Buffer.from(message)).slice(0, 32);
  const doc = {
    format: COSIGN_FORMAT, id, decision: 'approve', intent: body, policy_checks: checks, message, alg: 'Ed25519',
    signature_b64, public_key_hex: key.public_key_hex, key_id: key.key_id,
    verify: { url: `/api/cosign/approval/${id}`, post: '/api/cosign/verify', public_key: '/api/cosign/key' },
  };
  // The approval hash goes into the PQ ledger, so every approval is a leaf of the RFC 6962 history roots.
  doc.approval_sha256 = sha(Buffer.from(message));
  if (ledger) {
    const led = await ledger.append({ kind: 'cosign_approval', format: COSIGN_FORMAT, approval_id: id, approval_sha256: doc.approval_sha256, key_id: key.key_id, payer: intent.payer ?? null, seller: intent.seller ?? null, payable_id: intent.payable_id ?? null, reads_sha256: intent.registry_reads?.reads_sha256 ?? null }).catch(() => null);
    if (led) doc.ledger = { seq: led.seq, entry_hash: led.entry_hash, inclusion: `/api/history/inclusion/${led.seq}` };
    if (led) { try { cosignHooks.onLedger?.(); } catch { /* root scheduling is best effort */ } }
  }
  await kv.put('cosign', `a:${id}`, doc);
  if (intent.seller && intent.payable_id) await kv.put('cosign', `p:${intent.seller}:${intent.payable_id}`, { id, signed_at });
  await kv.put('cosign', 'latest', { id, signed_at }).catch(() => {});
  return doc;
}

/** A refusal: nothing is signed. What the co-signer read is stored (unsigned) and its hash goes into the PQ ledger. */
export async function recordRefusal({ code, intent, reads }, { now = () => new Date(), kv = { get: kvGet, put: kvPut }, ledger = null } = {}) {
  const body = { format: 'PVOCS1-REFUSE', decision: 'refuse', code, intent, registry_reads: reads, refused_at: now().toISOString(), signed: false };
  const refusal_sha256 = sha(Buffer.from(canonicalJson(body)));
  const id = refusal_sha256.slice(0, 32);
  let led = null;
  if (ledger) led = await ledger.append({ kind: 'cosign_refusal', refusal_id: id, refusal_sha256, code, payer: intent?.payer ?? null, payer_agent: reads?.payer_agent?.token_id ?? null, seller: intent?.seller ?? null, payable_id: intent?.payable_id ?? null }).catch(() => null);
  const doc = { id, refusal_sha256, ...body, ...(led ? { ledger: { seq: led.seq, entry_hash: led.entry_hash } } : {}) };
  await kv.put('cosign', `r:${id}`, doc).catch(() => {});
  const raw = await kv.get('cosign', 'refusals').catch(() => null);
  const list = (raw?.value ?? raw ?? []);
  await kv.put('cosign', 'refusals', [{ id, code, payer: intent?.payer ?? null, payer_agent: reads?.payer_agent?.token_id ?? null, refused_at: body.refused_at }, ...(Array.isArray(list) ? list : [])].slice(0, 50)).catch(() => {});
  return doc;
}

/** Pure verification of an approval document against a public key (hex). */
export function verifyApproval(doc, publicKeyHex) {
  const checks = [];
  try {
    const msg = approvalMessage(doc.intent);
    checks.push({ id: 'message', ok: doc.message === msg, label: 'The signed message is exactly PVOCS1 + the canonical intent' });
    checks.push({ id: 'id', ok: doc.id === sha(Buffer.from(msg)).slice(0, 32), label: 'The approval id is the SHA-256 prefix of the message' });
    const pub = createPublicKey({ key: Buffer.concat([SPKI_PREFIX, Buffer.from(publicKeyHex, 'hex')]), format: 'der', type: 'spki' });
    checks.push({ id: 'signature', ok: edVerify(null, Buffer.from(msg), pub, Buffer.from(doc.signature_b64, 'base64')), label: 'The Ed25519 co-signature verifies against the co-signer public key' });
  } catch (e) {
    checks.push({ id: 'signature', ok: false, label: `Not a valid approval: ${String(e?.message ?? e).slice(0, 80)}` });
  }
  return { valid: checks.every((c) => c.ok), checks };
}

export function publicCosignInfo(key = cosignKey()) {
  if (!key) return { enabled: false };
  return {
    enabled: true, format: COSIGN_FORMAT, alg: 'Ed25519', public_key_hex: key.public_key_hex, key_id: key.key_id,
    signs: 'an approval over each payment intent (payer, payee, payable, amount, book, parameter hash) before the sponsored pay_ccd transaction is returned for signing',
    separate_from: ['payer key', 'fee sponsor key'],
    reads_before_signing: 'the payer agent on the CIS-8004 registry <12802,0> at the last finalized block (exists, Active, badge valid, card hash equals the on-chain hash, agentWallet is the paying account), the seller agent on the payable (Active, badge valid) and the payee verdict (Match). Any failed read: the co-signer refuses and nothing is signed. The reads are inside the signed approval; the approval hash is a PQ ledger entry covered by the history roots.',
    verify_cli: 'npx payonce-pq-verify cosign <payable_id|tx>',
    verify: { key: '/api/cosign/key', approval: '/api/cosign/approval/{id}', by_payable: '/api/cosign/payable/{seller}/{id}', by_ref: '/api/cosign/for/{payable_id|seller:payable_id|tx}', latest: '/api/cosign/latest', refusals: '/api/cosign/refusals', post: '/api/cosign/verify' },
    message_rule: 'message = "PVOCS1\\n" + canonicalJson(intent); signature = Ed25519 over the UTF-8 message',
  };
}

export async function approvalByPayable(seller, id, kv = { get: kvGet }) {
  const p = await kv.get('cosign', `p:${seller}:${id}`).catch(() => null);
  const ref = p?.value ?? p;
  if (!ref?.id) return null;
  const a = await kv.get('cosign', `a:${ref.id}`).catch(() => null);
  return a?.value ?? a ?? null;
}


/** The approval's PQ ledger row and the first signed history root whose tree covers it (root null while pending). */
export async function ledgerContext(doc, { kv = { get: kvGet }, history = null } = {}) {
  const seq = doc?.ledger?.seq ?? null;
  if (!seq) return { ledger_row: null, root: null, inclusion: null };
  const row = unwrapKv(await kv.get('vop_ledger', `e:${String(seq).padStart(10, '0')}`).catch(() => null));
  let root = null;
  try {
    const h = history ?? (await import('./history-wiring.mjs')).history;
    const l = await h.list({ limit: 500 });
    const cover = (l.roots ?? []).filter((x) => Number(x.tree_size) >= Number(seq)).sort((a, b) => a.n - b.n)[0] ?? null;
    if (cover) root = { n: cover.n, tree_size: cover.tree_size, anchor_tx: cover.anchor?.tx_hash ?? cover.anchor_tx ?? null, inclusion: `/api/history/inclusion/${seq}?root=${cover.n}` };
  } catch { root = null; }
  return { ledger_row: row ?? null, root, inclusion: `/api/history/inclusion/${seq}`, ...(root ? {} : { root_status: 'pending: the next history root covers this approval' }) };
}
const unwrapKv = (r) => r?.value ?? r;


/** What the co-signer checked before signing, in plain positive words, for receipts and the UI. */
export function checksSummary(reads) {
  if (!reads) return null;
  const checks = (reads.checks ?? []).map((c) => ({ id: c.id, ok: !!c.ok, label: c.label, ...(c.detail ? { detail: c.detail } : {}) }));
  const kind = reads.payer_kind ?? (reads.payer_agent ? 'agent' : 'wallet');
  const passed = checks.filter((c) => c.ok).length;
  const headline = kind === 'agent'
    ? `Registry-checked approval: payer agent ${reads.payer_agent?.token_id ?? ''} Active on CIS-8004 ${reads.registry}, badge valid, card hash matches, agentWallet is the paying account; seller agent Active with a valid badge; payee verdict Match.`
    : `Registry-checked approval: the paying account is a Concordium wallet account; seller agent ${reads.seller_agent?.token_id ?? ''} Active on CIS-8004 ${reads.registry} with a valid badge; payee verdict Match.`;
  return { registry_checked: checks.length > 0 && passed === checks.length, payer_kind: kind, headline, passed, total: checks.length, checks, registry: reads.registry, finalized_block: reads.payer_agent?.block_hash ?? reads.seller_agent?.block_hash ?? reads.payer_wallet_account?.finalized_block ?? null, reads_sha256: reads.reads_sha256 ?? null };
}

export function cosignRoutes({ sendJson, apiError, readBody, resolveRef = null }) {
  const unwrap = (r) => r?.value ?? r;
  const withCheck = (doc) => ({ approval: doc, verification: verifyApproval(doc, cosignKey()?.public_key_hex ?? doc.public_key_hex), published_key: publicCosignInfo() });
  return [
    ['GET', /^\/api\/cosign\/key$/, async (req, res) => sendJson(res, 200, publicCosignInfo())],
    ['GET', /^\/api\/cosign\/approval\/([0-9a-f]{32})$/, async (req, res, m) => {
      const d = unwrap(await kvGet('cosign', `a:${m[1]}`).catch(() => null));
      return d ? sendJson(res, 200, { ...withCheck(d), ...(await ledgerContext(d)) }) : apiError(res, 404, 'no_approval', 'app', 'No co-signer approval with that id.');
    }],
    ['GET', /^\/api\/cosign\/payable\/([1-9A-HJ-NP-Za-km-z]{50})\/(\d{1,19})$/, async (req, res, m) => {
      const d = await approvalByPayable(m[1], m[2]);
      return d ? sendJson(res, 200, { ...withCheck(d), ...(await ledgerContext(d)) }) : apiError(res, 404, 'no_approval', 'app', 'No co-signer approval is stored for that payable.');
    }],
    ['GET', /^\/api\/cosign\/latest$/, async (req, res) => {
      // The newest approval a signed history root already covers, so a verifier never races the next root.
      // ?include_pending=1 returns the newest approval even while its root is pending.
      const ref = unwrap(await kvGet('cosign', 'latest').catch(() => null));
      const d = ref?.id ? unwrap(await kvGet('cosign', `a:${ref.id}`).catch(() => null)) : null;
      if (!d) return apiError(res, 404, 'no_approval', 'app', 'No co-signer approval yet.');
      const ctx = await ledgerContext(d);
      const pendingOk = /[?&]include_pending=1\b/.test(req.url ?? '');
      if (ctx.root || pendingOk) {
        if (ctx.root) await kvPut('cosign', 'latest_covered', { id: d.id, seq: d.ledger?.seq ?? null }).catch(() => {});
        return sendJson(res, 200, { ...withCheck(d), ...ctx, selected: ctx.root ? 'newest approval, covered by a signed root' : 'newest approval, root pending' });
      }
      const cref = unwrap(await kvGet('cosign', 'latest_covered').catch(() => null));
      const d2 = cref?.id ? unwrap(await kvGet('cosign', `a:${cref.id}`).catch(() => null)) : null;
      const ctx2 = d2 ? await ledgerContext(d2) : null;
      if (d2 && ctx2?.root) return sendJson(res, 200, { ...withCheck(d2), ...ctx2, selected: 'newest approval covered by a signed root', newer_pending: { id: d.id, seq: d.ledger?.seq ?? null, root_status: 'the next history root covers it (cut within a minute)' } });
      return sendJson(res, 200, { ...withCheck(d), ...ctx, selected: 'newest approval, root pending' });
    }],
    ['GET', /^\/api\/cosign\/refusals$/, async (req, res) => sendJson(res, 200, { refusals: unwrap(await kvGet('cosign', 'refusals').catch(() => null)) ?? [], note: 'Refused intents: nothing was signed. GET /api/cosign/refusal/{id} for what the co-signer read.' })],
    ['GET', /^\/api\/cosign\/refusal\/([0-9a-f]{32})$/, async (req, res, m) => {
      const d = unwrap(await kvGet('cosign', `r:${m[1]}`).catch(() => null));
      return d ? sendJson(res, 200, d) : apiError(res, 404, 'no_refusal', 'app', 'No co-signer refusal with that id.');
    }],
    ['GET', /^\/api\/cosign\/for\/([1-9A-HJ-NP-Za-km-z]{50}(?::|%3A|%3a)\d{1,19}|\d{1,19}|[0-9a-fA-F]{64})$/, async (req, res, m) => {
      // Clients that percent-encode the seller:payable separator (encodeURIComponent) reach the same lookup.
      const ref = m[1].replace(/%3A/i, ':');
      const k = await (resolveRef ?? (async () => null))(ref).catch(() => null);
      if (!k) return apiError(res, 404, 'no_approval', 'app', 'Could not resolve that reference to a payable.');
      const d = await approvalByPayable(k.seller, k.payable_id);
      if (!d) return apiError(res, 404, 'no_approval', 'app', 'No co-signer approval is stored for that payable.');
      return sendJson(res, 200, { ...withCheck(d), resolved: k, ...(await ledgerContext(d)) });
    }],
    ['POST', /^\/api\/cosign\/verify$/, async (req, res) => {
      const body = await readBody(req, 32 * 1024);
      const doc = body?.approval ?? body;
      if (!doc?.intent || !doc?.signature_b64) return apiError(res, 400, 'bad_approval', 'app', 'Post an approval document (intent + signature_b64).');
      const key = cosignKey();
      const v = verifyApproval(doc, key?.public_key_hex ?? doc.public_key_hex);
      return sendJson(res, 200, { ...v, signed_by_published_key: !!key && doc.public_key_hex === key.public_key_hex, key_id: key?.key_id ?? null });
    }],
  ];
}
