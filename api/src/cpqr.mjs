// CPQR-1 (Concordium PQ Release) read API. The live module is CPQR-1.1 `cpqr_v1_1` on testnet: the reference
// vault (public break-it challenge) and the PQ Agent Mandate in one module. The first module `concordium_pq_vault`
// <13228,0> stays readable as v1 history under /api/cpqr/v1/*.
// Reference implementation by PayOnce, built by devmo. Spec: docs/CPQR-1.md.
//
//   GET  /api/cpqr                     protocol + deployment summary (public key, vault, module, costs)
//   GET  /api/cpqr/vault               live state from the node: balance, locks, releases, refused attempts, mandate
//                                      counters, registered PQ key (alg, root, seed, height, next unused leaf, epoch)
//   GET  /api/cpqr/attempts            refused attempts (Refused events, from CCDScan) + PayOnce's own attack suite
//   GET  /api/cpqr/digest?lock_id=&seller=&payee=&leaf=   the digest a CPQR-1.1 signer signs (computed locally,
//                                      cross-checked against the contract's release_digest view) + the gate dry-run
//   POST /api/cpqr/verify {param_hex, lock_id}            verify a ReleaseParam against the on-chain key + lock
//                                      (pure hash-based check, no signing, no transaction)
//   GET  /api/cpqr/v1/vault, /api/cpqr/v1/attempts        the v1 module <13228,0>, read-only history
// Never signs and never sends: PayOnce's CPQR-1 secret key is not on this server.
import fs from 'node:fs';
import { AccountAddress, ContractAddress, ReceiveName, Parameter, CcdAmount } from '@concordium/web-sdk';
import { vClient } from './consent.mjs';
import { withRetry } from './node-retry.mjs';
import * as P from '../../packages/payonce-pq-verify/src/cpqr.mjs';
import * as M from '../../packages/payonce-pq-verify/src/cpqr-mandate.mjs';

const CCDSCAN = 'https://api-ccdscan.testnet.concordium.com/api/graphql';
const OWNER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
/** The two deployments. `v11` is live; `v1` is history (its key and locks stay as they were). */
export const DEPLOYMENTS = {
  v11: { id: 'v11', version: 'CPQR-1.1', name: 'cpqr_v1_1', runFile: new URL('../../docs/proof/cpqr-v1-1-testnet-run.json', import.meta.url), addr: (r) => r?.contract, errors: M.ERRORS_V11 },
  v1: { id: 'v1', version: 'CPQR-1 v1', name: 'concordium_pq_vault', runFile: new URL('../../docs/proof/cpqr1-testnet-run.json', import.meta.url), addr: (r) => r?.vault, errors: P.ERRORS },
};
const LIVE = DEPLOYMENTS.v11;
export class CpqrError extends Error { constructor(status, code, msg) { super(msg); this.status = status; this.code = code; } }

export function runFacts(d = LIVE) {
  try { return JSON.parse(fs.readFileSync(d.runFile, 'utf8')); } catch { return null; }
}
const addrOf = (s) => { const [i, j] = String(s).match(/\d+/g).map(BigInt); return ContractAddress.create(i, j); };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const acctBytes = (a) => Buffer.from(AccountAddress.fromBase58(a).decodedAddress);

async function invoke(method, param = Buffer.alloc(0), c = vClient(), d = LIVE) {
  const run = runFacts(d);
  if (!d.addr(run)) throw new CpqrError(503, 'not_deployed', 'The CPQR-1 vault is not deployed yet.');
  // Read-only invoke: retried on a transient node answer (429 / UNAVAILABLE / timeout), never on a contract answer.
  const r = await withRetry(() => c.invokeContract({ contract: addrOf(d.addr(run)), method: ReceiveName.fromString(`${d.name}.${method}`), parameter: Parameter.fromBuffer(param), amount: CcdAmount.fromMicroCcd(0n), invoker: AccountAddress.fromBase58(run.owner ?? OWNER) }), { tries: 4, baseMs: 600, maxMs: 4000 });
  if (r.tag !== 'success') throw new CpqrError(502, 'invoke_failed', `${method} failed: ${JSON.stringify(r.reason ?? {}).slice(0, 200)}`);
  const rv = r.returnValue; return Buffer.from(rv instanceof Uint8Array ? rv : rv?.buffer ?? []);
}

// ---------------------------------------------------------------- v1 decoders (history module <13228,0>)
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
/** Decode one logged v1 Event (hex). Tags: 0 Initialized 1 PqKeyRegistered 2 Locked 3 Released 4 Refused 5 KeyRotated. */
export function parseEvent(hex) {
  const b = Buffer.from(hex, 'hex'); const tag = b[0];
  if (tag === 4) { const lock = b.readBigUInt64LE(1); const st = b[9]; const sender = st === 0 ? P.accountFromBytes(b.subarray(10, 42)) : `<${b.readBigUInt64LE(10)},${b.readBigUInt64LE(18)}>`; const code = b.readInt32LE(st === 0 ? 42 : 26); return { kind: 'Refused', lock_id: lock === 0xffffffffffffffffn ? null : Number(lock), sender, code, reason: P.ERRORS[code] ?? String(code) }; }
  if (tag === 3) return released(b);
  if (tag === 2) return { kind: 'Locked', lock_id: Number(b.readBigUInt64LE(1)), owner: P.accountFromBytes(b.subarray(9, 41)), amount_micro_ccd: b.readBigUInt64LE(41).toString() };
  return { kind: ['Initialized', 'PqKeyRegistered', 'Locked', 'Released', 'Refused', 'KeyRotated'][tag] ?? `tag${tag}` };
}
function released(b) {
  return { kind: 'Released', lock_id: Number(b.readBigUInt64LE(1)), owner: P.accountFromBytes(b.subarray(9, 41)), seller: P.accountFromBytes(b.subarray(41, 73)), payee: P.accountFromBytes(b.subarray(73, 105)), amount_micro_ccd: b.readBigUInt64LE(105).toString(), leaf: b.readUInt32LE(113), digest: b.subarray(117, 149).toString('hex'), proof_anchor: b.subarray(149, 181).toString('hex'), vop_evidence: b.subarray(181, 213).toString('hex') };
}

// ---------------------------------------------------------------- v1.1 decoders (live module cpqr_v1_1)
export function parseViewV11(b) {
  const u = (o) => b.readBigUInt64LE(32 + o); const n = (o) => Number(u(o));
  return {
    network_id: b.subarray(0, 32).toString('hex'), book: `<${u(0)},${u(8)}>`, cis8004: `<${u(16)},${u(24)}>`, next_lock: n(40),
    stats: { locks: n(104), releases: n(112), refused_attempts: n(120), rotations: n(88), recoveries: n(96) },
    mandates: { set: n(48), revoked: n(56), green: n(64), red: n(72), paid_micro_ccd: u(80).toString(), refused_mandates: n(128), next_mandate: n(32) },
    balance_micro_ccd: u(136).toString(),
  };
}
export function parseKeyV11(b) {
  if (b[0] !== 1) return null;
  let o = 1; const alg = b[o]; const root = b.subarray(o + 1, o + 33).toString('hex'); const seed = b.subarray(o + 33, o + 65).toString('hex'); const height = b[o + 65]; o += 66;
  const next_leaf = b.readUInt32LE(o); o += 4; const next_commit = b.subarray(o, o + 32).toString('hex'); o += 32; const recovery_delay_ms = Number(b.readBigUInt64LE(o)); o += 8;
  let recovery = null; if (b[o++] === 1) { recovery = { root: b.subarray(o + 1, o + 33).toString('hex') }; o += 66; recovery.unlock_at = new Date(Number(b.readBigUInt64LE(o))).toISOString(); recovery.started_at = new Date(Number(b.readBigUInt64LE(o + 8))).toISOString(); o += 16; }
  const epoch = b.readUInt32LE(o); o += 12; const rotations = b.readUInt32LE(o);
  // The last leaf (2^h - 1) is reserved for rotate / cancel_recovery: it is never spent on a release.
  return { alg, alg_name: alg === 1 ? 'WOTS+ w=16 n=32 SHA-256 / Merkle' : `unknown ${alg}`, root, seed, height, next_leaf, one_time_keys_left: Math.max(0, 2 ** height - 1 - next_leaf), reserved_leaf: 2 ** height - 1, next_commit, recovery_delay_ms, recovery, epoch, rotations };
}
const EV11 = ['Initialized', 'KeyRegistered', 'MandateSet', 'MandateRevoked', 'Decision', 'KeyRotated', 'RecoveryStarted', 'RecoveryCancelled', 'RecoveryFinished', 'Locked', 'Released', 'Refused', 'MandateRefused'];
/** Decode one logged v1.1 Event (hex). */
export function parseEventV11(hex) {
  const b = Buffer.from(hex, 'hex'); const tag = b[0]; const kind = EV11[tag] ?? `tag${tag}`;
  if (kind === 'Refused') {
    const lock = b.readBigUInt64LE(1); const st = b[9]; const sender = st === 0 ? P.accountFromBytes(b.subarray(10, 42)) : `<${b.readBigUInt64LE(10)},${b.readBigUInt64LE(18)}>`;
    let o = st === 0 ? 42 : 26; const code = b.readInt32LE(o); o += 4; const leaf = b[o] === 1 ? b.readUInt32LE(o + 1) : null;
    return { kind, lock_id: lock === 0xffffffffffffffffn ? null : Number(lock), sender, code, reason: M.ERRORS_V11[code] ?? String(code), leaf_consumed: leaf != null, leaf };
  }
  if (kind === 'Released') return released(b);
  if (kind === 'Locked') return { kind, lock_id: Number(b.readBigUInt64LE(1)), owner: P.accountFromBytes(b.subarray(9, 41)), amount_micro_ccd: b.readBigUInt64LE(41).toString(), payable_ref: b.subarray(49, 81).toString('hex') };
  if (kind === 'Decision') { const verdict = b.readInt32LE(118); return { kind, mandate_id: Number(b.readBigUInt64LE(1)), nonce: b.readUInt32LE(9), rail: ['ccd', 'x402', 'plt'][b[13]] ?? b[13], seller: P.accountFromBytes(b.subarray(14, 46)), payee: P.accountFromBytes(b.subarray(46, 78)), amount_micro_ccd: b.readBigUInt64LE(78).toString(), reference: b.subarray(86, 118).toString('hex'), verdict: verdict === 0 ? 'green' : 'red', code: verdict, reason: verdict === 0 ? null : M.ERRORS_V11[verdict] ?? String(verdict), vop_evidence: b.subarray(122, 154).toString('hex') }; }
  if (kind === 'MandateRefused') { const code = b.readInt32LE(37); return { kind, owner: P.accountFromBytes(b.subarray(1, 33)), leaf: b.readUInt32LE(33), code, reason: M.ERRORS_V11[code] ?? String(code) }; }
  return { kind };
}
const dec = (d) => (d.id === 'v11' ? { view: parseViewV11, key: parseKeyV11, event: parseEventV11 } : { view: parseView, key: parseKey, event: parseEvent });

const vaultCache = new Map();
export async function vaultState({ c, d = LIVE } = {}) {
  const hit = vaultCache.get(d.id);
  if (hit && Date.now() - hit.at < 20_000) return { ...hit.v, cached: true };
  const run = runFacts(d); const X = dec(d);
  try {
    const view = X.view(await invoke('view', Buffer.alloc(0), c, d));
    const key = X.key(await invoke('get_key', acctBytes(run.owner), c, d));
    const locks = {};
    for (const [label, l] of Object.entries(run.locks ?? {})) locks[label] = { lock_id: Number(l.lock_id), ...parseLock(await invoke('get_lock', u64(l.lock_id), c, d)) };
    const v = { live: true, read_at: new Date().toISOString(), version: d.version, module: d.name, vault: d.addr(run), book: view.book, balance_ccd: Number(view.balance_micro_ccd) / 1e6, ...view, owner: run.owner, pq_key: key, locks, ...(d.id === 'v11' ? { history_v1: { vault: runFacts(DEPLOYMENTS.v1)?.vault ?? null, api: '/api/cpqr/v1/vault' } } : { superseded_by: { version: 'CPQR-1.1', vault: runFacts(LIVE)?.contract ?? null } }) };
    vaultCache.set(d.id, { v, at: Date.now() });
    return v;
  } catch (e) {
    if (hit) return { ...hit.v, live: false, stale_since: new Date(hit.at).toISOString(), node_error: String(e.message ?? e).slice(0, 160) };
    // Last recorded run (the challenge file) so the UI can show a real balance and time, never 0 or a bare 503.
    const rec = run;
    const ch = rec?.locks?.challenge;
    const amt = ch ? Number(ch.amount_micro ?? ch.amount_micro_ccd ?? 0) / 1e6 : (Number(rec?.balance_ccd ?? 0) || 0);
    if (rec?.contract || rec?.vault || amt) {
      return {
        live: false,
        read_at: rec.released_at ?? rec.at ?? rec.locks?.challenge?.created_at ?? new Date().toISOString(),
        stale_since: new Date().toISOString(),
        version: d.version,
        module: d.name,
        vault: d.addr(rec) ?? rec.contract ?? rec.vault ?? null,
        book: rec.book ?? null,
        balance_ccd: amt,
        owner: rec.owner ?? null,
        pq_key: rec.pq_key ?? null,
        locks: rec.locks ?? {},
        node_error: String(e.message ?? e).slice(0, 160),
      };
    }
    throw e;
  }
}

const attemptsCache = new Map();
export async function attempts({ fetchImpl = fetch, d = LIVE } = {}) {
  const run = runFacts(d); const X = dec(d);
  const hit = attemptsCache.get(d.id);
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  const [i, j] = String(d.addr(run)).match(/\d+/g);
  const query = `query($i: UnsignedLong!, $j: UnsignedLong!) { contract(contractAddressIndex: $i, contractAddressSubIndex: $j) { contractEvents(skip: 0, take: 100) { totalCount items { transactionHash blockSlotTime event { __typename ... on ContractUpdated { receiveName eventsAsHex { nodes } } } } } } }`;
  let events = []; let source = 'ccdscan'; let error;
  try {
    const r = await fetchImpl(CCDSCAN, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables: { i: Number(i), j: Number(j) } }), signal: AbortSignal.timeout(15000) });
    const js = await r.json();
    for (const it of js?.data?.contract?.contractEvents?.items ?? []) {
      for (const h of it.event?.eventsAsHex?.nodes ?? []) {
        const ev = X.event(h);
        if (['Refused', 'Released', 'Decision', 'MandateRefused'].includes(ev.kind)) events.push({ tx: it.transactionHash, at: it.blockSlotTime, entrypoint: it.event?.receiveName, ...ev });
      }
    }
  } catch (e) { source = 'unavailable'; error = String(e.message ?? e).slice(0, 120); }
  const v = { version: d.version, vault: d.addr(run), source, error, refused: events.filter((e) => e.kind === 'Refused'), released: events.filter((e) => e.kind === 'Released'), ...(d.id === 'v11' ? { mandate_decisions: events.filter((e) => e.kind === 'Decision'), mandate_refused: events.filter((e) => e.kind === 'MandateRefused') } : {}), our_attack_suite: run.attacks ?? [], our_releases: (run.releases ?? []).map(({ param_hex, ...r }) => r) };
  attemptsCache.set(d.id, { v, at: Date.now() });
  return v;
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
  const key = parseKeyV11(await invoke('get_key', acctBytes(lock.owner)));
  if (!key) throw new CpqrError(404, 'no_pq_key', 'The lock owner has no registered PQ key.');
  const leafN = leaf == null ? key.next_leaf : leaf;
  const local = M.releaseDigest({ network: run.network_id, contract: run.contract, owner: lock.owner, root: key.root, leaf: leafN, lockId: BigInt(lock_id), seller, payee, amountMicro: BigInt(lock.amount_micro_ccd), payableRef: lock.payable_ref }).toString('hex');
  const q = Buffer.concat([u64(lock_id), acctBytes(seller), acctBytes(payee), (() => { const b = Buffer.alloc(4); b.writeUInt32LE(leafN); return b; })()]);
  const onchain = (await invoke('release_digest', q)).toString('hex');
  // Gate dry-run (S3): attempt_release with a placeholder signature at this leaf. -13 (BadSignature) means every
  // other check passes, so a real signature would release. In CPQR-1.1 a valid signature always consumes its leaf
  // (even when a later gate refuses), so sign only on -13 and never at the reserved last leaf.
  const out = M.decodeOutcome(await invoke('attempt_release', Buffer.from(M.placeholderRelease({ lockId: BigInt(lock_id), seller, payee, leaf: leafN, height: key.height }), 'hex')));
  const gate_code = out.outcome === 'released' ? 0 : out.code;
  const last_leaf = leafN >= key.reserved_leaf;
  const gate_ok = gate_code === -13 && !last_leaf;
  return { version: LIVE.version, network_id: run.network_id, lock_id: Number(lock_id), leaf: leafN, digest: local, contract_digest: onchain, match: local === onchain, gate_code, gate_reason: M.ERRORS_V11[gate_code] ?? null, last_leaf_reserved: last_leaf, gate_ok, sign_rule: 'sign only when gate_ok: the dry-run rejects -13 (all gates pass) and the leaf is not the last one (reserved for rotate)', signer: 'CPQR-1 WOTS+ signer: npx -p payonce-pq-verify payonce-pq-verify cpqr sign ...' };
}

export async function verifyParam({ param_hex, lock_id, version }) {
  if (!/^[0-9a-f]+$/i.test(String(param_hex ?? '')) || String(param_hex).length > 20000) throw new CpqrError(400, 'bad_param', 'param_hex must be the hex ReleaseParam.');
  const d = version === 'v1' ? DEPLOYMENTS.v1 : LIVE;
  const run = runFacts(d);
  const p = P.decodeReleaseParam(param_hex);
  // The lock is the one named inside the signed parameter; a different lock_id would mix one lock's amount with
  // another lock's digest, so it is refused rather than silently used.
  if (lock_id != null && lock_id !== '' && checkLockId(lock_id) !== String(p.lockId)) throw new CpqrError(400, 'lock_mismatch', `lock_id ${lock_id} differs from the lock in the ReleaseParam (${p.lockId}).`);
  const id = String(p.lockId);
  const lock = parseLock(await invoke('get_lock', u64(id), undefined, d));
  if (!lock) throw new CpqrError(404, 'lock_not_found', `No lock ${id}.`);
  const key = dec(d).key(await invoke('get_key', acctBytes(lock.owner), undefined, d));
  if (!key) throw new CpqrError(404, 'no_pq_key', 'The lock owner has no registered PQ key.');
  const v = d.id === 'v11'
    ? M.verifyReleaseV11({ paramHex: param_hex, network: run.network_id, contract: run.contract, owner: lock.owner, root: key.root, seed: key.seed, height: key.height, amountMicro: BigInt(lock.amount_micro_ccd), payableRef: lock.payable_ref })
    : P.verifyRelease({ paramHex: param_hex, vault: run.vault, owner: lock.owner, root: key.root, seed: key.seed, height: key.height, amountMicroCcd: BigInt(lock.amount_micro_ccd), payableRef: lock.payable_ref });
  // After a rotation or recovery the contract only knows the current key. A release signed under a published,
  // retired key still verifies against that key's root, but can never release anything again.
  let under = 'current';
  if (!v.ok && d.id === 'v11') {
    for (const h of run.key_history ?? []) {
      const w = M.verifyReleaseV11({ paramHex: param_hex, network: run.network_id, contract: run.contract, owner: lock.owner, root: h.root, seed: h.seed, height: h.height, amountMicro: BigInt(lock.amount_micro_ccd), payableRef: lock.payable_ref });
      if (w.ok) { Object.assign(v, w); under = `retired key ${h.root.slice(0, 12)}… (${h.retired_by.split(' ')[0]})`; break; }
    }
  }
  const reserved = d.id === 'v11' && v.leaf >= key.reserved_leaf;
  if (under !== 'current') return { version: d.version, ...v, signature_valid: true, signed_under: under, current_key: key.root, leaf_status: 'retired_key', lock_status: lock.status, would_release: false };
  return { version: d.version, ...v, signature_valid: v.ok, signed_under: v.ok ? 'current' : null, current_key: key.root, leaf_status: v.leaf < key.next_leaf ? 'spent' : reserved ? 'reserved' : v.leaf === key.next_leaf ? 'next_unused' : 'out_of_order', lock_status: lock.status, would_release: v.ok && !reserved && v.leaf === key.next_leaf && lock.status === 'Open' ? 'only if the VoP gate also passes (or payee == owner)' : false };
}


export async function getMandate(idRaw) {
  const id = checkLockId(idRaw, 'mandate_id');
  const b = await invoke('get_mandate', u64(id));
  const m = M.decodeMandate(b);
  if (!m) throw new CpqrError(404, 'mandate_not_found', `No mandate ${id}.`);
  return { version: LIVE.version, contract: runFacts()?.contract, mandate: m };
}
export async function checkPayment({ mandate_id, nonce = 0, rail = 'ccd', seller, payee, amount_micro, reference }) {
  const id = checkLockId(mandate_id, 'mandate_id');
  const sellerA = checkAccount(seller, 'seller');
  const payeeA = checkAccount(payee, 'payee');
  const amt = checkLockId(amount_micro, 'amount_micro');
  const railN = typeof rail === 'number' ? rail : M.RAIL[String(rail).toLowerCase()];
  if (railN == null) throw new CpqrError(400, 'bad_input', 'rail must be ccd, x402 or plt.');
  const nonceN = nonce == null || nonce === '' ? 0 : checkLeaf(nonce) ?? 0;
  let ref = reference;
  if (ref == null || ref === '') ref = '00'.repeat(32);
  if (!/^[0-9a-f]{64}$/i.test(String(ref))) throw new CpqrError(400, 'bad_input', 'reference must be 32 bytes hex.');
  const param = M.encodeIntent({ mandateId: BigInt(id), nonce: nonceN, rail: railN, seller: sellerA, payee: payeeA, amountMicro: BigInt(amt), reference: ref });
  const v = M.decodeVerdict(await invoke('check', param));
  return { version: LIVE.version, contract: runFacts()?.contract, mandate_id: id, nonce: nonceN, rail: ['ccd', 'x402', 'plt'][railN], seller: sellerA, payee: payeeA, amount_micro: amt, ...v };
}

export function summary() {
  const run = runFacts(); const v1 = runFacts(DEPLOYMENTS.v1);
  const rel = run?.releases?.[0];
  return {
    protocol: 'CPQR-1: Concordium PQ Release',
    version: LIVE.version,
    by: 'Reference implementation by PayOnce, built by devmo (https://github.com/mohamedwael201193/payonce)',
    spec: 'https://github.com/mohamedwael201193/payonce/blob/main/docs/CPQR-1.md',
    claim: 'Release of a CPQR-1 lock requires a hash-based post-quantum signature (WOTS+, SHA-256, Merkle tree of one-time keys) verified on chain by the Concordium contract, and a VoP Match for the payee. A valid signature always consumes its leaf; every digest binds the network (genesis hash). Payments themselves use Concordium\'s standard signatures.',
    custody: 'The payment flow is non-custodial (mandate payments are forwarded in the same transaction). The vault is a reference lock that holds only the public testnet challenge.',
    scheme: { alg: 1, name: 'WOTS+ w=16 n=32 SHA-256 under a Merkle tree (XMSS-style)', sig_chains: P.LEN, sig_bytes: P.LEN * 32, tree_height: run?.pq_key?.height ?? 10, release_param_bytes: rel?.param_hex ? rel.param_hex.length / 2 : null, reserved_leaf: 'the last leaf (2^h - 1) is kept for rotate / cancel_recovery' },
    deployment: run ? { network: 'testnet', network_id: run.network_id, module: LIVE.name, vault: run.contract, book: run.book, cis8004: run.cis8004, module_ref: run.module_ref, owner: run.owner, pq_public_key_at_first_release: run.pq_key, costs: run.costs ?? null } : null,
    challenge: run?.locks?.challenge ? { lock_id: Number(run.locks.challenge.lock_id), amount_ccd: Number(run.locks.challenge.amount_micro ?? run.locks.challenge.amount_micro_ccd) / 1e6, vault: run.contract, rules: 'https://github.com/mohamedwael201193/payonce/blob/main/docs/challenge/BREAK_THE_VAULT.md' } : null,
    history: v1 ? { version: 'CPQR-1 v1', module: DEPLOYMENTS.v1.name, vault: v1.vault, module_ref: v1.module_ref, note: 'first module, kept as history; superseded by CPQR-1.1', api: ['GET /api/cpqr/v1/vault', 'GET /api/cpqr/v1/attempts', 'GET /api/cpqr/mandate/:id', 'GET|POST /api/cpqr/check'] } : null,
    endpoints: ['GET /api/cpqr', 'GET /api/cpqr/vault', 'GET /api/cpqr/attempts', 'GET /api/cpqr/digest?lock_id=&seller=&payee=&leaf=', 'POST /api/cpqr/verify {param_hex, lock_id?, version?}', 'GET /api/cpqr/v1/vault', 'GET /api/cpqr/v1/attempts', 'GET /api/cpqr/mandate/:id', 'GET|POST /api/cpqr/check'],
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
    ['GET', /^\/api\/cpqr\/v1\/vault$/, wrap(async (req) => { await limited('cpqr:vault', 60)(req); return vaultState({ d: DEPLOYMENTS.v1 }); })],
    ['GET', /^\/api\/cpqr\/v1\/attempts$/, wrap(async (req) => { await limited('cpqr:attempts', 30)(req); return attempts({ d: DEPLOYMENTS.v1 }); })],
    ['GET', /^\/api\/cpqr\/mandate\/(\d+)$/, wrap(async (req, _res, m) => { await limited('cpqr:mandate', 30)(req); return getMandate(m[1]); })],
    ['GET', /^\/api\/cpqr\/check$/, wrap(async (req) => { await limited('cpqr:check', 30)(req); return checkPayment(qs(req)); })],
    ['POST', /^\/api\/cpqr\/check$/, wrap(async (req) => { await limited('cpqr:check', 30)(req); return checkPayment(await readBody(req, 8 * 1024)); })],
  ];
}
