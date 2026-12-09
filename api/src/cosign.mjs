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
export async function approveIntent(intent, { checks = [], key = cosignKey(), now = () => new Date(), kv = { put: kvPut } } = {}) {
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
  await kv.put('cosign', `a:${id}`, doc);
  if (intent.seller && intent.payable_id) await kv.put('cosign', `p:${intent.seller}:${intent.payable_id}`, { id, signed_at });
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
    verify: { key: '/api/cosign/key', approval: '/api/cosign/approval/{id}', by_payable: '/api/cosign/payable/{seller}/{id}', post: '/api/cosign/verify' },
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

export function cosignRoutes({ sendJson, apiError, readBody }) {
  const unwrap = (r) => r?.value ?? r;
  const withCheck = (doc) => ({ approval: doc, verification: verifyApproval(doc, cosignKey()?.public_key_hex ?? doc.public_key_hex), published_key: publicCosignInfo() });
  return [
    ['GET', /^\/api\/cosign\/key$/, async (req, res) => sendJson(res, 200, publicCosignInfo())],
    ['GET', /^\/api\/cosign\/approval\/([0-9a-f]{32})$/, async (req, res, m) => {
      const d = unwrap(await kvGet('cosign', `a:${m[1]}`).catch(() => null));
      return d ? sendJson(res, 200, withCheck(d)) : apiError(res, 404, 'no_approval', 'app', 'No co-signer approval with that id.');
    }],
    ['GET', /^\/api\/cosign\/payable\/([1-9A-HJ-NP-Za-km-z]{50})\/(\d{1,19})$/, async (req, res, m) => {
      const d = await approvalByPayable(m[1], m[2]);
      return d ? sendJson(res, 200, withCheck(d)) : apiError(res, 404, 'no_approval', 'app', 'No co-signer approval is stored for that payable.');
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
