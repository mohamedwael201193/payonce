// PQ payee binding (PVOPB1) and PQ challenge-response (PVOPC1). Testnet.
//
// A payee registers an ML-DSA-65 (FIPS 204) public key by signing ONE statement twice:
//   - with the new PQ key (proves possession of the PQ secret key), and
//   - with its Concordium wallet (signMessage; proves the account holder chose this key, verified against the
//     account's keys on chain).
// The statement's SHA-256 is anchored on chain (registerData "PVOPB1" + sha256(statement), 38 bytes) and chained into
// the verdict ledger, so the binding is timestamped BEFORE any quantum computer exists. After Q-day an attacker who
// forges the Ed25519 wallet signature still cannot (a) back-date a binding past the anchor, or (b) answer a PVOPC1
// challenge, which needs the ML-DSA secret key. Agents call check_payee (pq_bound) and verify a fresh PVOPC1 answer
// before paying. Limits: Concordium transfers themselves remain Ed25519; this is a payee-authenticity layer, not a
// post-quantum signed payment.
import { createHash, randomBytes } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

export const PQ_PK_BYTES = 1952;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{50}$/;

export class PqBindError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

export function bindStatement({ account, pkSha, nonce, issuedAt, network = 'testnet' }) {
  return `PayOnce post-quantum payee key (PVOPB1)\nnetwork: ${network}\naccount: ${account}\nml-dsa-65 key sha256: ${pkSha}\nnonce: ${nonce}\nissued: ${issuedAt}`;
}
export function challengeStatement({ account, pkSha, nonce, expiresAt, network = 'testnet' }) {
  return `PVOPC1|${network}|${account}|${pkSha}|${nonce}|${expiresAt}`;
}
export const bindAnchorHex = (statement) => Buffer.concat([Buffer.from('PVOPB1'), Buffer.from(sha(Buffer.from(statement)), 'hex')]).toString('hex');

export function pqVerify(sigB64, message, pkB64) {
  try { return ml_dsa65.verify(new Uint8Array(Buffer.from(sigB64, 'base64')), new TextEncoder().encode(message), new Uint8Array(Buffer.from(pkB64, 'base64'))); } catch { return false; }
}

/** deps: { kv: {get, put, putIfAbsent}, verifyWallet(account, message, signature) -> bool, ledger?, send(dataHex) -> {txHash}, now? } */
export function createPqBind(deps) {
  const now = deps.now ?? Date.now;
  const TTL = 15 * 60_000;

  async function request({ account, pq_public_key_b64 } = {}) {
    if (!ADDR.test(String(account ?? ''))) throw new PqBindError(400, 'bad_account', 'account must be a Concordium account address.');
    const pk = Buffer.from(String(pq_public_key_b64 ?? ''), 'base64');
    if (pk.length !== PQ_PK_BYTES) throw new PqBindError(400, 'bad_key', `pq_public_key_b64 must be an ML-DSA-65 public key (${PQ_PK_BYTES} bytes).`);
    const id = randomBytes(12).toString('hex');
    const rec = { id, account, pk_b64: pk.toString('base64'), pk_sha256: sha(pk), nonce: randomBytes(16).toString('hex'), issued_at: new Date(now()).toISOString(), expires_ms: now() + TTL, used: false };
    rec.statement = bindStatement({ account, pkSha: rec.pk_sha256, nonce: rec.nonce, issuedAt: rec.issued_at });
    await deps.kv.put('pq_bind_req', id, rec);
    return { request_id: id, statement: rec.statement, expires_at: new Date(rec.expires_ms).toISOString(), sign_with: 'ML-DSA-65 over the UTF-8 statement (pq_signature_b64) AND the Concordium wallet signMessage(account, statement) (wallet_signature JSON {credIndex:{keyIndex:hex}}). Then POST /api/pq/bind/:id/verify.' };
  }

  async function anchor(statement) {
    const key = sha(Buffer.from(statement));
    const have = await deps.kv.get('pq_bind_anchor', key);
    if (have && have.state !== 'failed_not_sent') return have;
    const rec = { data_hex: bindAnchorHex(statement), state: 'claimed', tx_hash: null, at: new Date(now()).toISOString() };
    if (have) await deps.kv.put('pq_bind_anchor', key, rec); else if (!(await deps.kv.putIfAbsent('pq_bind_anchor', key, rec))) return deps.kv.get('pq_bind_anchor', key);
    try { const s = await deps.send(rec.data_hex); const d = { ...rec, state: 'sent', tx_hash: s.txHash }; await deps.kv.put('pq_bind_anchor', key, d); return d; }
    catch (e) { const st = e?.notSent === true ? 'failed_not_sent' : 'unknown'; const d = { ...rec, state: st, note: st === 'unknown' ? 'No answer from the node: status unknown, NOT resent.' : String(e?.message ?? e).slice(0, 160) }; await deps.kv.put('pq_bind_anchor', key, d); return d; }
  }

  async function verify(id, { pq_signature_b64, wallet_signature } = {}) {
    const r = await deps.kv.get('pq_bind_req', String(id ?? ''));
    if (!r) throw new PqBindError(404, 'not_found', 'No such binding request.');
    if (r.used) return get(r.account);
    if (now() > r.expires_ms) throw new PqBindError(410, 'expired', 'This binding request expired; request a new one.');
    if (!pqVerify(String(pq_signature_b64 ?? ''), r.statement, r.pk_b64)) throw new PqBindError(422, 'bad_pq_signature', 'The ML-DSA-65 signature does not verify over the statement with the submitted key.');
    let sig = wallet_signature;
    if (typeof sig === 'string') { try { sig = JSON.parse(sig); } catch { sig = null; } }
    if (!sig || typeof sig !== 'object') throw new PqBindError(400, 'bad_wallet_signature', 'wallet_signature is the wallet’s JSON {credIndex: {keyIndex: hex}}.');
    const okW = await deps.verifyWallet(r.account, r.statement, sig).catch(() => false);
    if (!okW) throw new PqBindError(422, 'bad_wallet_signature', 'The wallet signature does not verify against the account’s keys on chain.');
    await deps.kv.put('pq_bind_req', r.id, { ...r, used: true });
    const prev = await deps.kv.get('pq_payee_key', r.account);
    const statement_sha256 = sha(Buffer.from(r.statement));
    const led = deps.ledger ? await deps.ledger.append({ kind: 'pq_bind', account: r.account, pk_sha256: r.pk_sha256, statement_sha256 }).catch(() => null) : null;
    const binding = {
      v: 'PVOPB1', account: r.account, version: (prev?.version ?? 0) + 1, pk_b64: r.pk_b64, pk_sha256: r.pk_sha256,
      statement: r.statement, statement_sha256, pq_signature_b64: pq_signature_b64, wallet_signature: sig, bound_at: new Date(now()).toISOString(),
      ledger: led ? { seq: led.seq, entry_hash: led.entry_hash } : null, anchor: null, replaces: prev ? { version: prev.version, pk_sha256: prev.pk_sha256 } : null,
    };
    await deps.kv.put('pq_payee_key', r.account, binding);
    const a = await anchor(r.statement).catch((e) => ({ state: 'error', note: String(e?.message ?? e).slice(0, 120) }));
    binding.anchor = { state: a?.state ?? null, tx_hash: a?.tx_hash ?? null, data_hex: a?.data_hex ?? bindAnchorHex(r.statement) };
    await deps.kv.put('pq_payee_key', r.account, binding);
    deps.ledger?.anchorHead?.({ urgent: true }).catch(() => {});
    return binding;
  }

  async function get(account) {
    const b = await deps.kv.get('pq_payee_key', String(account ?? ''));
    if (!b) throw new PqBindError(404, 'not_bound', 'This account has not bound a post-quantum key.');
    return b;
  }

  async function status(account) {
    const b = await deps.kv.get('pq_payee_key', String(account ?? '')).catch(() => null);
    return b ? { bound: true, key_sha256: b.pk_sha256, version: b.version, bound_at: b.bound_at, anchor_tx: b.anchor?.tx_hash ?? null, challenge: 'POST /api/pq/challenge {account}' } : { bound: false };
  }

  async function challenge({ account } = {}) {
    const b = await get(account);
    const id = randomBytes(12).toString('hex');
    const exp = new Date(now() + 5 * 60_000).toISOString();
    const c = { id, account: b.account, pk_sha256: b.pk_sha256, nonce: randomBytes(16).toString('hex'), expires_at: exp, answered: false };
    c.challenge = challengeStatement({ account: b.account, pkSha: b.pk_sha256, nonce: c.nonce, expiresAt: exp });
    await deps.kv.put('pq_challenge', id, c);
    return { challenge_id: id, challenge: c.challenge, expires_at: exp, answer_with: 'ML-DSA-65 signature over the challenge with the bound key; POST /api/pq/challenge/:id/answer {signature_b64}' };
  }

  async function answer(id, { signature_b64 } = {}) {
    const c = await deps.kv.get('pq_challenge', String(id ?? ''));
    if (!c) throw new PqBindError(404, 'not_found', 'No such challenge.');
    if (c.answered) return c;
    if (now() > Date.parse(c.expires_at)) throw new PqBindError(410, 'expired', 'This challenge expired.');
    const b = await get(c.account);
    if (b.pk_sha256 !== c.pk_sha256) throw new PqBindError(409, 'key_changed', 'The payee bound a new key after this challenge was issued.');
    if (!pqVerify(String(signature_b64 ?? ''), c.challenge, b.pk_b64)) throw new PqBindError(422, 'bad_pq_signature', 'The answer does not verify with the bound ML-DSA-65 key.');
    const done = { ...c, answered: true, signature_b64, verified_at: new Date(now()).toISOString() };
    await deps.kv.put('pq_challenge', c.id, done);
    return done;
  }

  async function getChallenge(id) {
    const c = await deps.kv.get('pq_challenge', String(id ?? ''));
    if (!c) throw new PqBindError(404, 'not_found', 'No such challenge.');
    return c;
  }

  return { request, verify, get, status, challenge, answer, getChallenge };
}
