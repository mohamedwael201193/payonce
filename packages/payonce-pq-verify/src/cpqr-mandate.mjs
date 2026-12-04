// CPQR-1 v1.1 PQ Agent Mandate: signer + verifier for the `cpqr_mandate` contract (non-custodial).
// Reference implementation by PayOnce, built by devmo: https://github.com/mohamedwael201193/payonce
// Byte-for-byte mirror of contracts/cpqr_mandate/src/lib.rs. Spec: docs/CPQR-1.md, "v1.1 PQ Agent Mandate".
//
// The accountable human signs ONE hash-based post-quantum authorization (WOTS+ w=16, SHA-256, Merkle) that
// scopes what an AI agent (CIS-8004 registry token + account) may pay: total budget, per-payment cap,
// (seller, payee) allowlist, expiry. PayOnce co-signs the mandate core with its pinned ML-DSA-65 (FIPS 204)
// PQ Bridge key; the contract anchors SHA-256 of that co-signature. Before every payment the contract
// returns green or red (agent identity, caps, budget, VoP Match, expiry, nonce) and logs the decision.
// The contract never holds funds.
//
// Key files are STATEFUL and SECRET: each leaf signs once, the state is persisted BEFORE a signature is
// returned. The last leaf of every tree is reserved for rotation. A keyring holds the current key and the
// committed next key (needed for rotation and emergency recovery): back it up offline, never in a repo.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { keygen, wotsSign, authPath, buildTree, verify, accountBytes, accountFromBytes, LEN, writeDurable, decodeReleaseParam } from './cpqr.mjs';

export const DEFAULT_MANDATE_CONTRACT = process.env.CPQR_MANDATE_CONTRACT || null;
export const PIN_MLDSA65 = 'f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985';
const tag = (s) => { const b = Buffer.alloc(24); Buffer.from(s).copy(b); if (Buffer.from(s).length > 24) throw new Error('tag'); return b; };
export const TAG_MANDATE = tag('Concordium/CPQR1/mandate');
export const TAG_REVOKE = tag('Concordium/CPQR1/revoke');
export const TAG_ROTATE2 = tag('Concordium/CPQR1/rotate2');
export const TAG_POP2 = tag('Concordium/CPQR1/keypop2');
export const TAG_COMMIT = tag('Concordium/CPQR1/nextkey');
export const TAG_CANCEL = tag('Concordium/CPQR1/cancel');
export const TAG_RELEASE = tag('Concordium/CPQR1/release');
/** Network ids (genesis block hashes) bound into every CPQR-1.1 digest. */
export const NETWORK = Object.freeze({ testnet: '4221332d34e1694168c2a0c0b3fd0f273809612cb13d000d5c2e00e85f50f796', mainnet: '9dd9ca4d19e9393877d2c44b70f89acbfc0883c2243e5eeaecc0d1cd0503f478' });
export const RAIL = Object.freeze({ ccd: 0, x402: 1, plt: 2 });
export const MIN_RECOVERY_DELAY_MS = 60_000;
export const ERRORS_V11 = Object.freeze({
  [-1]: 'ParseParams', [-2]: 'NotAccount', [-3]: 'KeyAlreadyRegistered', [-4]: 'BadKeyParams', [-5]: 'NoPqKey', [-6]: 'ZeroAmount',
  [-7]: 'AmountMismatch', [-8]: 'NotFound', [-9]: 'LeafUsed', [-10]: 'LeafOutOfOrder', [-11]: 'KeysExhausted', [-12]: 'BadSignatureShape',
  [-13]: 'BadSignature', [-14]: 'BookUnavailable', [-15]: 'PayeeNotInBook', [-16]: 'PayeeNotBound', [-17]: 'PayeeNotMature', [-18]: 'NoVopAck',
  [-19]: 'VopNotMatch', [-20]: 'VopAckStale', [-21]: 'TransferFailed', [-22]: 'LogFull', [-23]: 'NoInitAmount', [-24]: 'KeyPreviouslyUsed',
  [-25]: 'UnsupportedAlg', [-26]: 'BadProofOfPossession', [-27]: 'OwnerPaySellerMismatch', [-28]: 'CommitMismatch', [-29]: 'NotAgent',
  [-30]: 'Inactive', [-31]: 'Expired', [-32]: 'OverCap', [-33]: 'OverBudget', [-34]: 'NotAllowed', [-35]: 'StaleEpoch', [-36]: 'RecoveryState',
  [-37]: 'Timelocked', [-38]: 'BadShape', [-39]: 'AgentNotActive', [-40]: 'AgentAccountMismatch', [-41]: 'RegistryUnavailable',
  [-42]: 'BadNonce', [-43]: 'BadRail', [-44]: 'NotOwner', [-45]: 'LockNotFound', [-46]: 'LockNotOpen',
});

const sha = (...parts) => { const h = createHash('sha256'); for (const p of parts) h.update(p); return h.digest(); };
const u8 = (n) => Buffer.from([n]);
const u32be = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const u32le = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const u64le = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const hexb = (h, len = 32) => { const b = Buffer.isBuffer(h) ? h : Buffer.from(String(h).replace(/^0x/, ''), 'hex'); if (b.length !== len) throw new Error(`expected ${len} bytes`); return b; };
const acc = (a) => (Buffer.isBuffer(a) ? a : accountBytes(a));
const netb = (n) => { const h = NETWORK[n] ?? n; if (!h) throw new Error('network required (testnet | mainnet | 32-byte genesis hash)'); return hexb(h); };
const cAddr = (v) => { const m = String(v).match(/^<?(\d+),\s*(\d+)>?$/); if (!m) throw new Error('contract address must look like <index,subindex>'); return Buffer.concat([u64le(m[1]), u64le(m[2])]); };
const vec = (xs) => Buffer.concat([u32le(xs.length), ...xs.map((x) => hexb(x))]);

// ---------------------------------------------------------------- digests

export const keyParams = (k) => ({ alg: k.alg ?? 1, root: k.root, seed: k.seed, height: k.height });
const keyBytes = (k) => Buffer.concat([u8(k.alg ?? 1), hexb(k.root), hexb(k.seed), u8(k.height)]);
/** SHA-256(TAG_COMMIT || alg || root || seed || height): the commitment to the next key. */
export const keyCommit = (k) => sha(TAG_COMMIT, keyBytes(k));
export const popDigest = ({ network, contract, owner, key, nextCommit }) => sha(TAG_POP2, netb(network), cAddr(contract), acc(owner), keyBytes(key), hexb(nextCommit));
/** terms = { agent, agentToken, maxTotalMicro, capMicro, expiryMs, allow: [[seller, payee], ...] } */
export function mandateCore({ network, contract, owner, terms }) {
  const t = terms;
  return sha(TAG_MANDATE, netb(network), cAddr(contract), acc(owner), acc(t.agent), u64le(t.agentToken), u64le(t.maxTotalMicro), u64le(t.capMicro), u64le(t.expiryMs), u8(t.allow.length), ...t.allow.flatMap(([s, p]) => [acc(s), acc(p)]));
}
export const mandateDigest = ({ core, root, leaf, mldsaHash }) => sha(TAG_MANDATE, hexb(core), hexb(root), u32be(leaf), hexb(mldsaHash));
export const revokeDigest = ({ network, contract, owner, root, leaf, mandateId }) => sha(TAG_REVOKE, netb(network), cAddr(contract), acc(owner), hexb(root), u32be(leaf), u64le(mandateId));
export const rotateDigest = ({ network, contract, owner, root, leaf, newKey, newNextCommit }) => sha(TAG_ROTATE2, netb(network), cAddr(contract), acc(owner), hexb(root), u32be(leaf), keyBytes(newKey), hexb(newNextCommit));
export const releaseDigest = ({ network, contract, owner, root, leaf, lockId, seller, payee, amountMicro, payableRef }) => sha(TAG_RELEASE, netb(network), cAddr(contract), acc(owner), hexb(root), u32be(leaf), u64le(lockId), acc(seller), acc(payee), u64le(amountMicro), hexb(payableRef));
export const cancelDigest = ({ network, contract, owner, root, leaf, startedAtMs }) => sha(TAG_CANCEL, netb(network), cAddr(contract), acc(owner), hexb(root), u32be(leaf), u64le(startedAtMs));

// ---------------------------------------------------------------- ML-DSA-65 co-signature (FIPS 204)

/** The exact text PayOnce's PQ Bridge key co-signs for a mandate. */
export const cosignMessage = (coreHex) => Buffer.from(`CPQR1-COSIGN-v1|mandate|${String(coreHex).toLowerCase()}`);
/** Hash anchored on chain: SHA-256 of the raw ML-DSA-65 signature bytes. */
export const mldsaHashOf = (sigB64) => sha(Buffer.from(sigB64, 'base64'));
/** Verify a mandate co-signature against the pinned PayOnce ML-DSA-65 key (fingerprint = SHA-256 of the public key). */
export function verifyCosign({ coreHex, signatureB64, publicKeyB64, pin = PIN_MLDSA65, anchoredHash = null }) {
  const pk = Buffer.from(publicKeyB64, 'base64');
  const pinned = sha(pk).toString('hex') === pin;
  let ok = false;
  try { ok = ml_dsa65.verify(new Uint8Array(Buffer.from(signatureB64, 'base64')), new Uint8Array(cosignMessage(coreHex)), new Uint8Array(pk)); } catch { ok = false; }
  const hash = mldsaHashOf(signatureB64).toString('hex');
  const anchored = anchoredHash == null ? null : hash === String(anchoredHash).toLowerCase();
  return { ok: ok && pinned && anchored !== false, signature_valid: ok, key_pinned: pinned, anchored, mldsa_hash: hash };
}

// ---------------------------------------------------------------- parameter encodings (concordium Serial)

const sigBytes = (s) => Buffer.concat([u32le(s.leaf), vec(s.sig), vec(s.path)]);
const termsBytes = (t) => Buffer.concat([acc(t.agent), u64le(t.agentToken), u64le(t.maxTotalMicro), u64le(t.capMicro), u64le(t.expiryMs), u32le(t.allow.length), ...t.allow.flatMap(([s, p]) => [acc(s), acc(p)])]);
export const encodeRegister = ({ key, nextCommit, recoveryDelayMs, pop }) => Buffer.concat([keyBytes(key), hexb(nextCommit), u64le(recoveryDelayMs), sigBytes(pop)]);
export const encodeSetMandate = ({ owner, terms, mldsaHash, auth }) => Buffer.concat([acc(owner), termsBytes(terms), hexb(mldsaHash), sigBytes(auth)]);
export const encodeIntent = ({ mandateId, nonce, rail, seller, payee, amountMicro, reference }) => Buffer.concat([u64le(mandateId), u32le(nonce), u8(rail), acc(seller), acc(payee), u64le(amountMicro), hexb(reference)]);
export const encodeRevoke = ({ mandateId, auth }) => Buffer.concat([u64le(mandateId), sigBytes(auth)]);
export const encodeRotate = ({ newKey, newNextCommit, auth, newPop }) => Buffer.concat([keyBytes(newKey), hexb(newNextCommit), sigBytes(auth), sigBytes(newPop)]);
export const encodeBeginRecovery = ({ newKey }) => keyBytes(newKey);
export const encodeFinishRecovery = ({ newNextCommit, newPop }) => Buffer.concat([hexb(newNextCommit), sigBytes(newPop)]);
export const encodeLock = ({ payableRef }) => hexb(payableRef);
export const encodeRelease = ({ lockId, seller, payee, auth }) => Buffer.concat([u64le(lockId), acc(seller), acc(payee), sigBytes(auth)]);
export const encodeCancelRecovery = ({ auth }) => sigBytes(auth);

/** Decode `get_mandate` return bytes (Option<Mandate>). */
export function decodeMandate(buf) {
  buf = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf), 'hex');
  let o = 0; const take = (n) => { if (o + n > buf.length) throw new Error('short Mandate'); const b = buf.subarray(o, o + n); o += n; return b; };
  if (take(1)[0] === 0) return null;
  const a = () => accountFromBytes(take(32)); const u64 = () => take(8).readBigUInt64LE(); const u32 = () => take(4).readUInt32LE(); const h = () => take(32).toString('hex');
  const m = { owner: a(), agent: a(), agent_token: u64(), max_total: u64(), per_payment_cap: u64(), expiry_ms: u64() };
  const n = u32(); m.allow = Array.from({ length: n }, () => [a(), a()]);
  Object.assign(m, { spent: u64(), nonce: u32(), refused: u32(), active: take(1)[0] === 1, epoch: u32(), core: h(), mldsa_hash: h(), leaf: u32(), set_at_ms: u64() });
  if (o !== buf.length) throw new Error('trailing bytes');
  return m;
}
/** Decode `check` / `authorize` return bytes (Verdict). */
export function decodeVerdict(buf) {
  buf = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf), 'hex');
  if (buf[0] === 0) return { verdict: 'green', nonce: buf.readUInt32LE(1), remaining_micro: buf.readBigUInt64LE(5) };
  const code = buf.readInt32LE(1);
  return { verdict: 'red', code, reason: ERRORS_V11[code] ?? 'unknown' };
}

// ---------------------------------------------------------------- keyring (SECRET, stateful)

/** A keyring: the current CPQR-1 key plus the committed next key (and the one after, for its commitment). */
export function newKeyring({ height = 10 } = {}) {
  if (!(height >= 2 && height <= 20)) throw new Error('height 2..20 (the last leaf is reserved for rotation)');
  return { format: 'CPQR-1.1-keyring', current: keygen({ height }).secret, next: keygen({ height }).secret, after: keygen({ height }).secret, history: [] };
}
export function saveKeyring(file, kr) { writeDurable(file, JSON.stringify(kr, null, 2)); }
export function loadKeyring(file) { const k = JSON.parse(fs.readFileSync(file, 'utf8')); if (k.format !== 'CPQR-1.1-keyring') throw new Error('not a CPQR-1.1 keyring'); return k; }
export const keyringPublic = (kr) => ({ key: keyParams(kr.current), next_commit: keyCommit(kr.next).toString('hex'), next_leaf: kr.current.next_leaf, spendable_left: 2 ** kr.current.height - 1 - Math.max(1, kr.current.next_leaf) });

const levelCache = new Map();
function levels(k) {
  if (!levelCache.has(k.root)) levelCache.set(k.root, buildTree(hexb(k.sk_seed), hexb(k.seed), k.height));
  const lv = levelCache.get(k.root); if (lv[k.height][0].toString('hex') !== k.root) throw new Error('key does not match its root'); return lv;
}
function signWith(k, leaf, digest) { return { leaf, sig: wotsSign(hexb(k.sk_seed), hexb(k.seed), leaf, digest), path: authPath(levels(k), leaf) }; }
/** Take the next leaf, persist the advance BEFORE signing (write-ahead). `reserved` allows the rotation leaf. */
function takeLeaf(kr, file, { reserved = false, expectLeaf = null, note }) {
  const k = kr.current; const leaf = k.next_leaf; const last = 2 ** k.height - 1;
  if (leaf === 0) throw new Error('key not registered yet (leaf 0 is the proof of possession)');
  if (expectLeaf != null && Number(expectLeaf) !== leaf) throw new Error(`on-chain next_leaf ${expectLeaf} != keyring next_leaf ${leaf}: refusing (one-time keys); resync first`);
  if (leaf > last || (!reserved && leaf >= last)) throw new Error(reserved ? 'tree fully used: use emergency recovery' : 'no spendable leaf left: rotate (the last leaf is reserved for rotation)');
  k.next_leaf = leaf + 1; k.signed.push({ leaf, note, at: new Date().toISOString() });
  if (file) saveKeyring(file, kr);
  return leaf;
}

/** Leaf 0 of the current key proves possession and commits to the next key. */
export function signRegister({ file, keyring = loadKeyring(file), network, contract, owner, recoveryDelayMs = 7 * 24 * 3600 * 1000 }) {
  const k = keyring.current; if (k.next_leaf !== 0) throw new Error('leaf 0 already used');
  if (recoveryDelayMs < MIN_RECOVERY_DELAY_MS) throw new Error('recovery delay too short');
  const nextCommit = keyCommit(keyring.next).toString('hex');
  const d = popDigest({ network, contract, owner, key: k, nextCommit });
  k.next_leaf = 1; k.signed.push({ leaf: 0, note: `pop ${contract} ${owner}`, at: new Date().toISOString() }); if (file) saveKeyring(file, keyring);
  const pop = signWith(k, 0, d);
  return { digest: d.toString('hex'), next_commit: nextCommit, param_hex: encodeRegister({ key: k, nextCommit, recoveryDelayMs, pop }).toString('hex') };
}

/** Sign a mandate. `mldsaHash` = SHA-256 of PayOnce's ML-DSA-65 co-signature over cosignMessage(core). */
export function signMandate({ file, keyring = loadKeyring(file), network, contract, owner, terms, mldsaHash, expectLeaf = null }) {
  if (!mldsaHash || /^0+$/.test(String(mldsaHash))) throw new Error('ML-DSA-65 co-signature hash required');
  const core = mandateCore({ network, contract, owner, terms });
  const leaf = takeLeaf(keyring, file, { expectLeaf, note: `mandate core ${core.toString('hex')}` });
  const d = mandateDigest({ core, root: keyring.current.root, leaf, mldsaHash });
  const auth = signWith(keyring.current, leaf, d);
  return { leaf, core: core.toString('hex'), digest: d.toString('hex'), param_hex: encodeSetMandate({ owner, terms, mldsaHash, auth }).toString('hex') };
}
export function signRevoke({ file, keyring = loadKeyring(file), network, contract, owner, mandateId, expectLeaf = null }) {
  const leaf = takeLeaf(keyring, file, { expectLeaf, note: `revoke ${mandateId}` });
  const d = revokeDigest({ network, contract, owner, root: keyring.current.root, leaf, mandateId });
  return { leaf, digest: d.toString('hex'), param_hex: encodeRevoke({ mandateId, auth: signWith(keyring.current, leaf, d) }).toString('hex') };
}
/** Planned rotation to the committed next key (the reserved last leaf may sign). The keyring shifts after the caller confirms. */
export function signRotate({ file, keyring = loadKeyring(file), network, contract, owner, expectLeaf = null }) {
  const newKey = keyring.next; const newNextCommit = keyCommit(keyring.after).toString('hex');
  const leaf = takeLeaf(keyring, file, { reserved: true, expectLeaf, note: `rotate to ${newKey.root}` });
  const d = rotateDigest({ network, contract, owner, root: keyring.current.root, leaf, newKey, newNextCommit });
  const auth = signWith(keyring.current, leaf, d);
  const popD = popDigest({ network, contract, owner, key: newKey, nextCommit: newNextCommit });
  newKey.next_leaf = 1; newKey.signed.push({ leaf: 0, note: `pop (rotate) ${contract} ${owner}`, at: new Date().toISOString() }); if (file) saveKeyring(file, keyring);
  return { leaf, digest: d.toString('hex'), param_hex: encodeRotate({ newKey, newNextCommit, auth, newPop: signWith(newKey, 0, popD) }).toString('hex') };
}
/** Emergency recovery, step 1 (no signature): reveal the committed next key. */
export const beginRecoveryParam = ({ keyring }) => encodeBeginRecovery({ newKey: keyring.next }).toString('hex');
/** Step 2 after the timelock: the next key proves possession and commits to the key after it. */
export function finishRecoveryParam({ file, keyring = loadKeyring(file), network, contract, owner }) {
  const newKey = keyring.next; const newNextCommit = keyCommit(keyring.after).toString('hex');
  const popD = popDigest({ network, contract, owner, key: newKey, nextCommit: newNextCommit });
  newKey.next_leaf = 1; newKey.signed.push({ leaf: 0, note: `pop (recovery) ${contract} ${owner}`, at: new Date().toISOString() }); if (file) saveKeyring(file, keyring);
  return encodeFinishRecovery({ newNextCommit, newPop: signWith(newKey, 0, popD) }).toString('hex');
}
/** Reference vault release. Leaf rules as everywhere: write-ahead, never the reserved last leaf. CPQR-1.1:
 *  a valid signature always consumes its leaf, so run a gate dry-run first (attempt_release with a placeholder
 *  signature must answer BadSignature -13) or the leaf may be spent on a refusal. */
export function signRelease({ file, keyring = loadKeyring(file), network, contract, owner, lockId, seller, payee, amountMicro, payableRef, expectLeaf = null }) {
  const leaf = takeLeaf(keyring, file, { expectLeaf, note: `release lock ${lockId} to ${payee}` });
  const d = releaseDigest({ network, contract, owner, root: keyring.current.root, leaf, lockId, seller, payee, amountMicro, payableRef });
  return { leaf, digest: d.toString('hex'), param_hex: encodeRelease({ lockId, seller, payee, auth: signWith(keyring.current, leaf, d) }).toString('hex') };
}
/** Placeholder-signature release for the gate dry-run (never valid). */
export function placeholderRelease({ lockId, seller, payee, leaf, height }) {
  const z = (i) => sha(Buffer.from(`CPQR-1.1 gate dry-run ${i}`));
  return encodeRelease({ lockId, seller, payee, auth: { leaf, sig: Array.from({ length: LEN }, (_, i) => z(i)), path: Array.from({ length: height }, (_, i) => z(100 + i)) } }).toString('hex');
}
/** Verify a CPQR-1.1 ReleaseParam offline against a published key (pure hash check, no chain access). */
export function verifyReleaseV11({ paramHex, network, contract, owner, root, seed, height, amountMicro, payableRef }) {
  const p = decodeReleaseParam(paramHex);
  const digest = releaseDigest({ network, contract, owner, root, leaf: p.leaf, lockId: p.lockId, seller: p.seller, payee: p.payee, amountMicro, payableRef });
  const ok = verify({ seed, root, height, leaf: p.leaf, digest, sig: p.sig, path: p.path });
  return { ok, leaf: p.leaf, lock_id: String(p.lockId), seller: p.seller, payee: p.payee, digest: digest.toString('hex') };
}
/** Decode release / attempt_release return bytes (AttemptOutcome). */
export function decodeOutcome(buf) {
  buf = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf), 'hex');
  if (buf[0] === 0) return { outcome: 'released' };
  const code = buf.readInt32LE(1);
  return { outcome: 'refused', code, reason: ERRORS_V11[code] ?? 'unknown', leaf_consumed: buf[5] === 1 };
}
export function signCancelRecovery({ file, keyring = loadKeyring(file), network, contract, owner, startedAtMs, expectLeaf = null }) {
  const leaf = takeLeaf(keyring, file, { reserved: true, expectLeaf, note: `cancel recovery ${startedAtMs}` });
  const d = cancelDigest({ network, contract, owner, root: keyring.current.root, leaf, startedAtMs });
  return { leaf, param_hex: encodeCancelRecovery({ auth: signWith(keyring.current, leaf, d) }).toString('hex') };
}
/** After a confirmed rotation / recovery: next becomes current, after becomes next, a fresh `after` is generated. */
export function shiftKeyring({ file, keyring = loadKeyring(file) }) {
  keyring.history.push({ root: keyring.current.root, retired_at: new Date().toISOString(), next_leaf: keyring.current.next_leaf });
  keyring.current = keyring.next; keyring.next = keyring.after; keyring.after = keyring.next.height ? keygen({ height: keyring.next.height }).secret : null;
  if (file) saveKeyring(file, keyring);
  return keyringPublic(keyring);
}

/** Verify a mandate end to end from its on-chain record: the WOTS+ signature (from the set_mandate tx parameter)
 *  and, optionally, the ML-DSA-65 co-signature against the pinned key. No trust in PayOnce. */
export function verifyMandate({ network, contract, owner, terms, mldsaHash, auth, key, cosign = null }) {
  const core = mandateCore({ network, contract, owner, terms });
  const d = mandateDigest({ core, root: key.root, leaf: auth.leaf, mldsaHash });
  const wots = verify({ seed: key.seed, root: key.root, height: key.height, leaf: auth.leaf, digest: d, sig: auth.sig, path: auth.path });
  const ml = cosign ? verifyCosign({ coreHex: core.toString('hex'), signatureB64: cosign.signature_b64, publicKeyB64: cosign.public_key_b64, anchoredHash: mldsaHash }) : null;
  return { ok: wots && (ml ? ml.ok : true), wots_valid: wots, mldsa: ml, core: core.toString('hex'), digest: d.toString('hex') };
}
export { LEN };
