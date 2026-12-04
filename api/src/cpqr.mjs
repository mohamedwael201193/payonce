// CPQR-1 (Concordium PQ Release) read API — the reference vault `concordium_pq_vault` on testnet.
// Reference implementation by PayOnce, built by devmo. Spec: docs/CPQR-1.md.
//
//   GET  /api/cpqr                     protocol + deployment summary (public key, vault, module, costs)
//   GET  /api/cpqr/vault               live vault state from the node: balance, locks, releases, refused attempts,
//                                      registered PQ key (alg, root, seed, height, next unused leaf), challenge lock
//   GET  /api/cpqr/attempts            refused attempts (Refused events, from CCDScan) + PayOnce's own attack suite
//   GET  /api/cpqr/digest?lock_id=&seller=&payee=&leaf=   the digest a CPQR-1 signer signs (computed locally,
//                                      cross-checked against the contract's release_digest view)
//   POST /api/cpqr/verify {param_hex, lock_id}            verify a ReleaseParam against the on-chain key + lock
//                                      (pure hash-based check, no signing, no transaction)
// Never signs and never sends: PayOnce's CPQR-1 secret key is not on this server.
import fs from 'node:fs';
import { AccountAddress, ContractAddress, ReceiveName, Parameter, CcdAmount } from '@concordium/web-sdk';
import { vClient } from './consent.mjs';
import { withRetry } from './node-retry.mjs';
import * as P from '../../packages/payonce-pq-verify/src/cpqr.mjs';
import { createHash } from 'node:crypto';

const RUN_FILE = new URL('../../docs/proof/cpqr1-testnet-run.json', import.meta.url);
const CCDSCAN = 'https://api-ccdscan.testnet.concordium.com/api/graphql';
const NAME = 'concordium_pq_vault';
const OWNER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
export class CpqrError extends Error { constructor(status, code, msg) { super(msg); this.status = status; this.code = code; } }

export function runFacts() {
  try { return JSON.parse(fs.readFileSync(RUN_FILE, 'utf8')); } catch { return null; }
}
const addrOf = (s) => { const [i, j] = String(s).match(/\d+/g).map(BigInt); return ContractAddress.create(i, j); };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };

async function invoke(method, param = Buffer.alloc(0), c = vClient()) {
  const run = runFacts();
  if (!run?.vault) throw new CpqrError(503, 'not_deployed', 'The CPQR-1 vault is not deployed yet.');
  // Read-only invoke: retried on a transient node answer (429 / UNAVAILABLE / timeout), never on a contract answer.
  const r = await withRetry(() => c.invokeContract({ contract: addrOf(run.vault), method: ReceiveName.fromString(`${NAME}.${method}`), parameter: Parameter.fromBuffer(param), amount: CcdAmount.fromMicroCcd(0n), invoker: AccountAddress.fromBase58(run.owner ?? OWNER) }), { tries: 4, baseMs: 600, maxMs: 4000 });
  if (r.tag !== 'success') throw new CpqrError(502, 'invoke_failed', `${method} failed: ${JSON.stringify(r.reason ?? {}).slice(0, 200)}`);
  const rv = r.returnValue; return Buffer.from(rv instanceof Uint8Array ? rv : rv?.buffer ?? []);
}
export function parseView(b) {
  return { book: `<${b.readBigUInt64LE(0)},${b.readBigUInt64LE(8)}>`, next_lock: Number(b.readBigUInt64LE(16)), stats: { locks: Number(b.readBigUInt64LE(24)), releases: Number(b.readBigUInt64LE(32)), refused_attempts: Number(b.readBigUInt64LE(40)), rotations: Number(b.readBigUInt64LE(48)) }, balance_micro_ccd: b.readBigUInt64LE(56).toString() };
}
export function parseKey(b) {
  if (b[0] !== 1) return null;
  return { alg: b[1], alg_name: b[1] === 1 ? 'WOTS+ w=16 n=32 SHA-256 / Merkle' : `unknown ${b[1]}`, root: b.subarray(2, 34).toString('hex'), seed: b.subarray(34, 66).toString('hex'), height: b[66], next_leaf: b.readUInt32LE(67), one_time_keys_left: 2 ** b[66] - b.readUInt32LE(67) };
}
export function parseLock(b) {
  if (b[0] !== 1) return null;
  const out = { owner: P.accountFromBytes(b.subarray(1, 33)), amount_micro_ccd: b.readBigUInt64LE(33).toString(), payable_ref: b.subarray(41, 73).toString('hex'), created_at: new Date(Number(b.readBigUInt64LE(73))).toISOString(), status: b[81] === 0 ? 'Open' : 'Released' };
  if (b[81] === 1) { out.released_to = P.accountFromBytes(b.subarray(114, 146)); out.leaf = b.readUInt32LE(146); out.released_at = new Date(Number(b.readBigUInt64LE(150))).toISOString(); }
  return out;
}
/** Decode one logged Event (hex). Tags: 0 Initialized 1 PqKeyRegistered 2 Locked 3 Released 4 Refused 5 KeyRotated. */
export function parseEvent(hex) {
  const b = Buffer.from(hex, 'hex'); const tag = b[0];
  if (tag === 4) { const lock = b.readBigUInt64LE(1); const st = b[9]; const sender = st === 0 ? P.accountFromBytes(b.subarray(10, 42)) : `<${b.readBigUInt64LE(10)},${b.readBigUInt64LE(18)}>`; const code = b.readInt32LE(st === 0 ? 42 : 26); return { kind: 'Refused', lock_id: lock === 0xffffffffffffffffn ? null : Number(lock), sender, code, reason: P.ERRORS[code] ?? String(code) }; }
  if (tag === 3) return { kind: 'Released', lock_id: Number(b.readBigUInt64LE(1)), owner: P.accountFromBytes(b.subarray(9, 41)), seller: P.accountFromBytes(b.subarray(41, 73)), payee: P.accountFromBytes(b.subarray(73, 105)), amount_micro_ccd: b.readBigUInt64LE(105).toString(), leaf: b.readUInt32LE(113), digest: b.subarray(117, 149).toString('hex'), proof_anchor: b.subarray(149, 181).toString('hex'), vop_evidence: b.subarray(181, 213).toString('hex') };
  if (tag === 2) return { kind: 'Locked', lock_id: Number(b.readBigUInt64LE(1)), owner: P.accountFromBytes(b.subarray(9, 41)), amount_micro_ccd: b.readBigUInt64LE(41).toString() };
  return { kind: ['Initialized', 'PqKeyRegistered', 'Locked', 'Released', 'Refused', 'KeyRotated'][tag] ?? `tag${tag}` };
}

let lastGood = null; let lastAt = 0;
export async function vaultState({ c } = {}) {
  if (lastGood && Date.now() - lastAt < 20_000) return { ...lastGood, cached: true };
  const run = runFacts();
  try {
    const view = parseView(await invoke('view', Buffer.alloc(0), c));
    const key = parseKey(await invoke('get_key', Buffer.from(AccountAddress.fromBase58(run.owner).decodedAddress), c));
    const locks = {};
    for (const [label, l] of Object.entries(run.locks ?? {})) locks[label] = { lock_id: Number(l.lock_id), ...parseLock(await invoke('get_lock', u64(l.lock_id), c)) };
    lastGood = { live: true, read_at: new Date().toISOString(), vault: run.vault, book: view.book, balance_ccd: Number(view.balance_micro_ccd) / 1e6, ...view, owner: run.owner, pq_key: key, locks };
    lastAt = Date.now();
    return lastGood;
  } catch (e) {
    if (lastGood) return { ...lastGood, live: false, stale_since: new Date(lastAt).toISOString(), node_error: String(e.message ?? e).slice(0, 160) };
    throw e;
  }
}

let attemptsCache = null; let attemptsAt = 0;
export async function attempts({ fetchImpl = fetch } = {}) {
  const run = runFacts();
  if (attemptsCache && Date.now() - attemptsAt < 60_000) return attemptsCache;
  const [i, j] = String(run.vault).match(/\d+/g);
  const query = `query($i: UnsignedLong!, $j: UnsignedLong!) { contract(contractAddressIndex: $i, contractAddressSubIndex: $j) { contractEvents(skip: 0, take: 100) { totalCount items { transactionHash blockSlotTime event { __typename ... on ContractUpdated { receiveName eventsAsHex { nodes } } } } } } }`;
  let events = []; let source = 'ccdscan'; let error;
  try {
    const r = await fetchImpl(CCDSCAN, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables: { i: Number(i), j: Number(j) } }), signal: AbortSignal.timeout(15000) });
    const js = await r.json();
    for (const it of js?.data?.contract?.contractEvents?.items ?? []) {
      for (const h of it.event?.eventsAsHex?.nodes ?? []) {
        const ev = parseEvent(h);
        if (ev.kind === 'Refused' || ev.kind === 'Released') events.push({ tx: it.transactionHash, at: it.blockSlotTime, entrypoint: it.event?.receiveName, ...ev });
      }
    }
  } catch (e) { source = 'unavailable'; error = String(e.message ?? e).slice(0, 120); }
  const out = { vault: run.vault, source, error, refused: events.filter((e) => e.kind === 'Refused'), released: events.filter((e) => e.kind === 'Released'), our_attack_suite: run.attacks ?? [], our_releases: (run.releases ?? []).map(({ param_hex, ...r }) => r) };
  attemptsCache = out; attemptsAt = Date.now();
  return out;
}

const U64 = /^(0|[1-9]\d{0,19})$/;
const U32 = /^(0|[1-9]\d{0,9})$/;
const ACCT = /^[1-9A-HJ-NP-Za-km-z]{50}$/;
/** Strict query/body checks: a malformed id or leaf is a 400, never a node call with a coerced value. */
export function checkLockId(v, name = 'lock_id') {
  const s = String(v ?? '');
  if (!U64.test(s) || BigInt(s) > 0xffffffffffffffffn) throw new CpqrError(400, 'bad_input', `${name} must be an unsigned integer (u64).`);
  return s;
}
export function checkLeaf(v) {
  if (v == null || v === '') return null;
  const s = String(v);
  if (!U32.test(s) || Number(s) > 0xffffffff) throw new CpqrError(400, 'bad_input', 'leaf must be an unsigned integer (u32).');
  return Number(s);
}
export function checkAccount(v, name) {
  const s = String(v ?? '');
  if (!ACCT.test(s)) throw new CpqrError(400, 'bad_input', `${name} must be a Concordium account address.`);
  try { AccountAddress.fromBase58(s); } catch { throw new CpqrError(400, 'bad_input', `${name} must be a Concordium account address.`); }
  return s;
}

export async function digestFor({ lock_id: lockIdRaw, seller: sellerRaw, payee: payeeRaw, leaf: leafRaw }) {
  const lock_id = checkLockId(lockIdRaw); const seller = checkAccount(sellerRaw, 'seller'); const payee = checkAccount(payeeRaw, 'payee'); const leaf = checkLeaf(leafRaw);
  const run = runFacts();
  const lock = parseLock(await invoke('get_lock', u64(lock_id)));
  if (!lock) throw new CpqrError(404, 'lock_not_found', `No lock ${lock_id}.`);
  const key = parseKey(await invoke('get_key', Buffer.from(AccountAddress.fromBase58(lock.owner).decodedAddress)));
  if (!key) throw new CpqrError(404, 'no_pq_key', 'The lock owner has no registered PQ key.');
  const leafN = leaf == null ? key.next_leaf : leaf;
  const local = P.releaseDigest({ vault: run.vault, owner: lock.owner, root: key.root, leaf: leafN, lockId: BigInt(lock_id), seller, payee, amountMicroCcd: BigInt(lock.amount_micro_ccd), payableRef: lock.payable_ref }).toString('hex');
  const q = Buffer.concat([u64(lock_id), Buffer.from(AccountAddress.fromBase58(seller).decodedAddress), Buffer.from(AccountAddress.fromBase58(payee).decodedAddress), (() => { const b = Buffer.alloc(4); b.writeUInt32LE(leafN); return b; })()]);
  const onchain = (await invoke('release_digest', q)).toString('hex');
  // Gate dry-run (red-team C1/S3): attempt_release with a placeholder signature at this leaf. In v1 every
  // non-signature check runs first, so -13 (BadSignature) means the gate would let a real signature through.
  // Any other code: a real signature would sit unconsumed in a refused tx. Do not sign.
  const dummy = (i) => createHash('sha256').update(`CPQR-1 gate dry-run ${i}`).digest();
  const pre = P.encodeReleaseParam({ lockId: BigInt(lock_id), seller, payee, leaf: leafN, sig: Array.from({ length: 67 }, (_, i) => dummy(i)), path: Array.from({ length: key.height }, (_, i) => dummy(100 + i)) });
  const out = await invoke('attempt_release', pre);
  const gate_code = out[0] === 0 ? 0 : out.readInt32LE(1);
  const last_leaf = leafN >= 2 ** key.height - 1;
  const gate_ok = gate_code === -13 && !last_leaf;
  return { lock_id: Number(lock_id), leaf: leafN, digest: local, contract_digest: onchain, match: local === onchain, gate_code, gate_reason: P.ERRORS[gate_code] ?? null, last_leaf_reserved: last_leaf, gate_ok, sign_rule: 'sign only when gate_ok: the dry-run rejects -13 (all gates pass) and the leaf is not the last one (reserved for rotate_key)', signer: 'CPQR-1 WOTS+ signer: npx -p payonce-pq-verify payonce-pq-verify cpqr sign ...' };
}

export async function verifyParam({ param_hex, lock_id }) {
  if (!/^[0-9a-f]+$/i.test(String(param_hex ?? '')) || String(param_hex).length > 20000) throw new CpqrError(400, 'bad_param', 'param_hex must be the hex ReleaseParam.');
  const run = runFacts();
  const d = P.decodeReleaseParam(param_hex);
  // The lock is the one named inside the signed parameter; a different lock_id would mix one lock's amount with
  // another lock's digest, so it is refused rather than silently used.
  if (lock_id != null && lock_id !== '' && checkLockId(lock_id) !== String(d.lockId)) throw new CpqrError(400, 'lock_mismatch', `lock_id ${lock_id} differs from the lock in the ReleaseParam (${d.lockId}).`);
  const id = String(d.lockId);
  const lock = parseLock(await invoke('get_lock', u64(id)));
  if (!lock) throw new CpqrError(404, 'lock_not_found', `No lock ${id}.`);
  const key = parseKey(await invoke('get_key', Buffer.from(AccountAddress.fromBase58(lock.owner).decodedAddress)));
  if (!key) throw new CpqrError(404, 'no_pq_key', 'The lock owner has no registered PQ key.');
  const v = P.verifyRelease({ paramHex: param_hex, vault: run.vault, owner: lock.owner, root: key.root, seed: key.seed, height: key.height, amountMicroCcd: BigInt(lock.amount_micro_ccd), payableRef: lock.payable_ref });
  return { ...v, signature_valid: v.ok, leaf_status: v.leaf < key.next_leaf ? 'spent' : v.leaf === key.next_leaf ? 'next_unused' : 'out_of_order', lock_status: lock.status, would_release: v.ok && v.leaf === key.next_leaf && lock.status === 'Open' ? 'only if the VoP gate also passes (or payee == owner)' : false };
}

export function summary() {
  const run = runFacts();
  return {
    protocol: 'CPQR-1: Concordium PQ Release',
    by: 'Reference implementation by PayOnce, built by devmo (https://github.com/mohamedwael201193/payonce)',
    spec: 'https://github.com/mohamedwael201193/payonce/blob/main/docs/CPQR-1.md',
    claim: 'Release of contract-held CCD requires a hash-based post-quantum signature (WOTS+, SHA-256, Merkle tree of one-time keys) verified on-chain by the Concordium contract, and a VoP Match for the payee.',
    scheme: { alg: 1, name: 'WOTS+ w=16 n=32 SHA-256 under a Merkle tree (XMSS-style)', sig_chains: P.LEN, sig_bytes: P.LEN * 32, tree_height: run?.pq_public_key?.height ?? 10, release_param_bytes: run?.releases?.[0]?.param_bytes ?? null },
    deployment: run ? { network: 'testnet', vault: run.vault, book: run.book, module_ref: run.module_ref, owner: run.owner, pq_public_key: run.pq_public_key, costs: run.costs ?? null } : null,
    challenge: run?.locks?.challenge ? { lock_id: Number(run.locks.challenge.lock_id), amount_ccd: Number(run.locks.challenge.amount_micro_ccd) / 1e6, rules: 'https://github.com/mohamedwael201193/payonce/blob/main/docs/challenge/BREAK_THE_VAULT.md' } : null,
    endpoints: ['GET /api/cpqr', 'GET /api/cpqr/vault', 'GET /api/cpqr/attempts', 'GET /api/cpqr/digest?lock_id=&seller=&payee=&leaf=', 'POST /api/cpqr/verify {param_hex, lock_id?}'],
  };
}

export function cpqrRoutes({ sendJson, apiError, readBody, clientIp, hitWindow }) {
  const limited = (key, perMin) => async (req) => { const w = await hitWindow(`${key}:${clientIp(req)}`, 60_000, perMin); if (!w.allowed) throw new CpqrError(429, 'rate_limited', 'Too many requests, slow down.'); };
  const qs = (req) => Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const plain = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
  const wrap = (fn) => async (req, res, m) => {
    try { return sendJson(res, 200, plain(await fn(req, res, m))); }
    catch (e) {
      if (e instanceof CpqrError) return apiError(res, e.status, e.code, 'app', e.message);
      if (/body too large|invalid JSON body/.test(String(e?.message))) return apiError(res, 400, 'bad_request', 'app', e.message);
      if (/bad base58|checksum|Concordium account|ReleaseParam|trailing|too long/i.test(String(e?.message))) return apiError(res, 400, 'bad_input', 'app', e.message);
      return apiError(res, 503, 'node_busy', 'chain', 'Could not read the vault from the node right now; retry shortly.');
    }
  };
  return [
    ['GET', /^\/api\/cpqr$/, wrap(async () => summary())],
    ['GET', /^\/api\/cpqr\/vault$/, wrap(async (req) => { await limited('cpqr:vault', 60)(req); return vaultState(); })],
    ['GET', /^\/api\/cpqr\/attempts$/, wrap(async (req) => { await limited('cpqr:attempts', 30)(req); return attempts(); })],
    ['GET', /^\/api\/cpqr\/digest$/, wrap(async (req) => { await limited('cpqr:digest', 30)(req); const q = qs(req); return digestFor(q); })],
    ['POST', /^\/api\/cpqr\/verify$/, wrap(async (req) => { await limited('cpqr:verify', 30)(req); return verifyParam(await readBody(req, 64 * 1024)); })],
  ];
}
