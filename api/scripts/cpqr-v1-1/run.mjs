// CPQR-1 v1.1 runbook (Concordium TESTNET), module cpqr_v1_1: reference vault (public break-it challenge,
// testnet bounty) + non-custodial PQ Agent Mandate. Every update is dry-run first and sent once (chain.mjs:
// journal before waiting, never resubmitted). A release is signed only after a gate dry-run with a placeholder
// signature answers BadSignature (-13): in v1.1 a valid signature always consumes its leaf.
// Public results: docs/proof/cpqr-v1-1-testnet-run.json. Secret keyring: CPQR_KEYRING (mode 600, never in git).
//   node run.mjs status [mandateId...]
//   node run.mjs deploy <module.wasm.v1>
//   CONFIRM=1 node run.mjs init <bookIndex> <cis8004Index>          (network id = testnet genesis hash)
//   node run.mjs lock <microCcd> <label> | release <lockId> <seller> <payee> | attack <kind> <lockId> [...]
//   node run.mjs keygen | register [recoveryDelayMs]
//   node run.mjs agent <tokenId>                                   (CIS-8004 agentOf read)
//   node run.mjs mandate <label> <agent> <token> <capMicro> <totalMicro> <ttlMs> <seller:payee>...
//   node run.mjs check|authorize <mandateId> <rail> <seller> <payee> <amountMicro> <label> [expectCode]
//   node run.mjs pay <mandateId> <seller> <payee> <amountMicro> <label> [expectCode]   (red: rejected tx, nothing moves)
//   node run.mjs revoke <mandateId> | rotate | begin-recovery | cancel-recovery | finish-recovery
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { AccountAddress, ContractAddress, ReceiveName, Parameter, CcdAmount, Energy, Transaction, Payload, ModuleReference, ContractName } from '@concordium/web-sdk';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { client, operator, operatorAddress, send, J } from '../pqvault/chain.mjs';
import * as M from '../../../packages/payonce-pq-verify/src/cpqr-mandate.mjs';
import { accountFromBytes } from '../../../packages/payonce-pq-verify/src/cpqr.mjs';
import { pqKeysFrom } from '../../src/pq-receipt.mjs';

const NAME = 'cpqr_v1_1';
const NETWORK = 'testnet';
const RUN = new URL('../../../docs/proof/cpqr-v1-1-testnet-run.json', import.meta.url);
const KR = process.env.CPQR_KEYRING;
const run = fs.existsSync(RUN) ? JSON.parse(fs.readFileSync(RUN, 'utf8')) : { network: 'testnet', network_id: M.NETWORK.testnet, module: 'cpqr_v1_1', spec: 'CPQR-1 v1.1 (docs/CPQR-1.md)', custody: 'mandate payments are never held (pay forwards in the same transaction); the reference vault holds only the public testnet bounty', steps: [] };
const save = () => fs.writeFileSync(RUN, JSON.stringify(run, null, 2) + '\n');
const step = (o) => { run.steps.push({ at: new Date().toISOString(), ...o }); save(); };
const c = client();
const [cmd, ...args] = process.argv.slice(2);
const sha = (b) => createHash('sha256').update(b).digest();
const addr = () => { if (!run.contract) throw new Error('no contract yet'); const [i, s] = run.contract.match(/\d+/g).map(BigInt); return ContractAddress.create(i, s); };
const me = () => operatorAddress();

async function invoke(contract, method, buf, amount = 0n, invoker = me()) {
  return c.invokeContract({ contract, method: ReceiveName.fromString(method), parameter: Parameter.fromBuffer(buf), amount: CcdAmount.fromMicroCcd(amount), invoker: AccountAddress.fromBase58(invoker) });
}
const rv = (r) => Buffer.from(r.returnValue.buffer);
function rejectCode(dry) { const s = J(dry.reason ?? {}); const m = s.match(/"rejectReason":(-?\d+)/); return m ? Number(m[1]) : null; }
async function update(method, buf, amount, label, { expectReject = null } = {}) {
  const dry = await invoke(addr(), `${NAME}.${method}`, buf, amount);
  if (expectReject == null && dry.tag !== 'success') { console.log(`[${label}] dry-run would reject ${rejectCode(dry)} ${J(dry.reason).slice(0, 200)} - not sent`); process.exit(1); }
  if (expectReject != null && (dry.tag === 'success' || rejectCode(dry) !== expectReject)) { console.log(`[${label}] dry-run ${dry.tag} ${rejectCode(dry)}, expected reject ${expectReject} - not sent`); process.exit(1); }
  const used = BigInt(dry.usedEnergy?.value ?? dry.usedEnergy ?? 20000);
  const nrg = used + used / 3n + 1000n;
  const r = await send(c, operator(), (h) => Transaction.updateContract(Payload.updateContract({ amount: CcdAmount.fromMicroCcd(amount), address: addr(), receiveName: ReceiveName.fromString(`${NAME}.${method}`), message: Parameter.fromBuffer(buf) }), Energy.create(nrg)).addMetadata(h).build(), label);
  return { ...r, dry };
}
const summary = (r) => { const s = r.sum ?? {}; return { tx: r.hash, ok: r.ok, block: r.s?.outcome?.blockHash, energy: s.energyCost, cost_micro_ccd: s.cost, reject: s.rejectReason ? J(s.rejectReason).slice(0, 200) : undefined }; };

async function view() {
  const b = rv(await invoke(addr(), `${NAME}.view`, Buffer.alloc(0)));
  const u = (o) => String(b.readBigUInt64LE(32 + o));
  return { network_id: b.subarray(0, 32).toString('hex'), book: `<${u(0)},${u(8)}>`, cis8004: `<${u(16)},${u(24)}>`, next_mandate: u(32), next_lock: u(40), mandates: u(48), revoked: u(56), green: u(64), red: u(72), paid_micro_ccd: u(80), rotations: u(88), recoveries: u(96), locks: u(104), releases: u(112), refused_releases: u(120), refused_mandates: u(128), balance_micro_ccd: u(136) };
}
async function getKey(owner = me()) {
  const b = rv(await invoke(addr(), `${NAME}.get_key`, Buffer.from(AccountAddress.fromBase58(owner).decodedAddress)));
  if (b[0] !== 1) return null;
  let o = 1; const key = { alg: b[o], root: b.subarray(o + 1, o + 33).toString('hex'), seed: b.subarray(o + 33, o + 65).toString('hex'), height: b[o + 65] }; o += 66;
  const next_leaf = b.readUInt32LE(o); o += 4; const next_commit = b.subarray(o, o + 32).toString('hex'); o += 32; const recovery_delay_ms = String(b.readBigUInt64LE(o)); o += 8;
  let recovery = null; if (b[o++] === 1) { recovery = { root: b.subarray(o + 1, o + 33).toString('hex') }; o += 66; recovery.unlock_at_ms = String(b.readBigUInt64LE(o)); recovery.started_at_ms = String(b.readBigUInt64LE(o + 8)); o += 16; }
  const epoch = b.readUInt32LE(o); o += 4; o += 8; const rotations = b.readUInt32LE(o);
  return { key, next_leaf, next_commit, recovery_delay_ms, recovery, epoch, rotations };
}
async function getMandate(id) { const p = Buffer.alloc(8); p.writeBigUInt64LE(BigInt(id)); return M.decodeMandate(rv(await invoke(addr(), `${NAME}.get_mandate`, p))); }
const JM = (m) => JSON.parse(J(m));
async function synced() {
  const kr = M.loadKeyring(KR); const k = await getKey();
  if (!k || k.key.root !== kr.current.root || k.next_leaf !== kr.current.next_leaf) { console.log('keyring / chain mismatch', J(k?.key?.root), k?.next_leaf, kr.current.root, kr.current.next_leaf, '- STOP'); process.exit(1); }
  return { kr, k };
}

if (cmd === 'status') {
  const info = await c.getAccountInfo(AccountAddress.fromBase58(me()));
  console.log('operator', me(), 'CCD', Number(info.accountAmount.microCcdAmount) / 1e6);
  if (run.contract) { console.log('contract', run.contract, J(await view())); console.log('key', J(await getKey())); for (const id of args) console.log('mandate', id, J(await getMandate(id))); for (const [l, x] of Object.entries(run.locks ?? {})) console.log('lock', l, J(await getLock(x.lock_id))); }
  process.exit(0);
}
if (cmd === 'agent') {
  const reg = run.cis8004 ?? '<12802,0>'; const [i] = reg.match(/\d+/g);
  const p = Buffer.alloc(9); p[0] = 8; p.writeBigUInt64LE(BigInt(args[0]), 1);
  const b = rv(await invoke(ContractAddress.create(BigInt(i), 0n), 'CIS-8004.agentOf', p));
  console.log('agentOf', args[0], b.length, 'bytes; owner', b[0] === 1 ? accountFromBytes(b.subarray(10, 42)) : null);
  process.exit(0);
}
if (cmd === 'deploy') {
  const file = fs.readFileSync(args[0]); const ref = sha(file).toString('hex');
  try { await c.getModuleSource(ModuleReference.fromHexString(ref)); console.log('module already on chain', ref); run.module_ref = ref; save(); process.exit(0); }
  catch (e) { if (!/NOT_FOUND|not found/i.test(`${e?.code} ${e?.message}`)) { console.log('module lookup failed:', e?.code); process.exit(1); } }
  const r = await send(c, operator(), (h) => Transaction.deployModule({ source: new Uint8Array(file.subarray(8)), version: 1 }).addMetadata(h).build(), 'deploy-cpqr-v1-1');
  run.module_ref = ref; step({ step: 'deploy_module', module_ref: ref, verifiable: 'contracts/cpqr_1_1/verifiable/', ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'init') {
  if (process.env.CONFIRM !== '1') { console.log('CONFIRM=1 required'); process.exit(1); }
  const [book, reg] = args; const g = (await c.getConsensusStatus()).genesisBlock; const gh = Buffer.from(g.buffer ?? g).toString('hex');
  if (gh !== M.NETWORK.testnet) { console.log('node genesis', gh, 'is not testnet - STOP'); process.exit(1); }
  const p = Buffer.alloc(64); Buffer.from(gh, 'hex').copy(p, 0); p.writeBigUInt64LE(BigInt(book), 32); p.writeBigUInt64LE(BigInt(reg), 48);
  const r = await send(c, operator(), (h) => Transaction.initContract({ amount: CcdAmount.fromMicroCcd(0n), moduleRef: ModuleReference.fromHexString(run.module_ref), initName: ContractName.fromString(NAME), param: Parameter.fromBuffer(p) }, Energy.create(30000n)).addMetadata(h).build(), 'init-cpqr-v1-1');
  const idx = r.sum?.contractInitialized?.address?.index ?? null;
  if (idx !== null) { run.contract = `<${idx},0>`; run.book = `<${book},0>`; run.cis8004 = `<${reg},0>`; }
  step({ step: 'init', contract: run.contract, book: run.book, cis8004: run.cis8004, ...summary(r) });
  process.exit(idx === null ? 1 : 0);
}
if (cmd === 'keygen') {
  if (!KR) throw new Error('CPQR_MANDATE_KEYRING required');
  if (fs.existsSync(KR)) { console.log('keyring exists', J(M.keyringPublic(M.loadKeyring(KR)))); process.exit(0); }
  const t0 = Date.now(); const kr = M.newKeyring({ height: Number(process.env.CPQR_HEIGHT ?? 10) }); M.saveKeyring(KR, kr);
  console.log('keyring', J(M.keyringPublic(kr)), Date.now() - t0, 'ms'); process.exit(0);
}
if (cmd === 'register') {
  if (await getKey()) { console.log('already registered'); process.exit(1); }
  const delay = Number(args[0] ?? 7 * 24 * 3600 * 1000);
  const reg = M.signRegister({ file: KR, network: NETWORK, contract: run.contract, owner: me(), recoveryDelayMs: delay });
  const r = await update('register_pq_key', Buffer.from(reg.param_hex, 'hex'), 0n, 'register-pq-key');
  const pub = M.keyringPublic(M.loadKeyring(KR));
  run.owner = me(); run.pq_key = { ...pub.key, next_commit: reg.next_commit, recovery_delay_ms: delay };
  step({ step: 'register_pq_key', owner: me(), ...pub.key, next_commit: reg.next_commit, recovery_delay_ms: delay, pop_digest: reg.digest, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'mandate') {
  const [label, agent, token, cap, total, ttl, ...pairs] = args;
  const { k } = await synced();
  const terms = { agent, agentToken: BigInt(token), capMicro: BigInt(cap), maxTotalMicro: BigInt(total), expiryMs: BigInt(Date.now() + Number(ttl)), allow: pairs.map((p) => p.split(':')) };
  // PayOnce PQ Bridge (sponsor) co-signs the exact mandate core with ML-DSA-65 (FIPS 204); verified off chain.
  const core = M.mandateCore({ network: NETWORK, contract: run.contract, owner: me(), terms }).toString('hex');
  const keys = pqKeysFrom({ secret: (() => { const l = fs.readFileSync(process.env.PAYONCE_KEY_ENV_FILE, 'utf8').match(/^\s*private_key\s*=\s*(.*)$/m); return l[1].replace(/^['"]|['"]$/g, '').trim(); })() });
  const pkB64 = Buffer.from(keys.publicKey).toString('base64');
  if (sha(Buffer.from(keys.publicKey)).toString('hex') !== M.PIN_MLDSA65) { console.log('ML-DSA key is not the pinned PQ Bridge key - STOP'); process.exit(1); }
  const sigB64 = Buffer.from(ml_dsa65.sign(new Uint8Array(M.cosignMessage(core)), keys.secretKey)).toString('base64');
  const mldsaHash = M.mldsaHashOf(sigB64).toString('hex');
  const s = M.signMandate({ file: KR, network: NETWORK, contract: run.contract, owner: me(), terms, mldsaHash, expectLeaf: k.next_leaf });
  const id = (await view()).next_mandate;
  const pre = await invoke(addr(), `${NAME}.set_mandate`, Buffer.from(s.param_hex, 'hex'));
  if (pre.tag !== 'success' || rv(pre)[0] !== 1) { console.log('set_mandate dry-run would not set a mandate (leaf would be spent on a refusal):', pre.tag, J(pre.reason ?? rv(pre)), '- not sent; keyring leaf already advanced (write-ahead), resync before the next signature'); process.exit(1); }
  const r = await update('set_mandate', Buffer.from(s.param_hex, 'hex'), 0n, `set-mandate-${label}`);
  const chk = M.verifyCosign({ coreHex: core, signatureB64: sigB64, publicKeyB64: pkB64, anchoredHash: (await getMandate(id)).mldsa_hash });
  const row = { label, mandate_id: id, owner: me(), agent, agent_token: token, per_payment_cap_micro: cap, max_total_micro: total, expiry_ms: String(terms.expiryMs), allow: terms.allow, core, leaf: s.leaf, digest: s.digest, mldsa65: { message: M.cosignMessage(core).toString(), signature_b64: sigB64, public_key_sha256: M.PIN_MLDSA65, anchored_hash: mldsaHash, verified_off_chain: chk.ok }, param_hex: s.param_hex };
  run.mandates = { ...(run.mandates ?? {}), [label]: row };
  step({ step: `set_mandate_${label}`, mandate_id: id, leaf: s.leaf, cosign_verified_off_chain: chk.ok, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
const intentOf = (id, rail, seller, payee, amount, label) => M.encodeIntent({ mandateId: BigInt(id), nonce: 0, rail, seller, payee, amountMicro: BigInt(amount), reference: sha(Buffer.from(`PayOnce mandate intent: ${label}`)) });
async function withNonce(id, rail, seller, payee, amount, label) { const m = await getMandate(id); const b = M.encodeIntent({ mandateId: BigInt(id), nonce: m?.nonce ?? 0, rail, seller, payee, amountMicro: BigInt(amount), reference: sha(Buffer.from(`PayOnce mandate intent: ${label}`)) }); return { b, nonce: m?.nonce ?? 0 }; }
if (cmd === 'check' || cmd === 'authorize') {
  const [id, rail, seller, payee, amount, label, expect] = args;
  const { b, nonce } = await withNonce(id, M.RAIL[rail] ?? Number(rail), seller, payee, amount, label);
  const v = M.decodeVerdict(rv(await invoke(addr(), `${NAME}.check`, b)));
  console.log('check', label, J(v));
  if (cmd === 'check') process.exit(0);
  const want = expect == null ? 0 : Number(expect);
  if ((v.verdict === 'green' ? 0 : v.code) !== want) { console.log(`expected ${want} - not sent`); process.exit(1); }
  const r = await update('authorize', b, 0n, `authorize-${label}`);
  const row = { label, entrypoint: 'authorize', mandate_id: id, nonce, rail, seller, payee, amount_micro: amount, verdict: v.verdict, code: v.code, reason: v.reason, ...summary(r) };
  run.decisions = [...(run.decisions ?? []), row]; step({ step: `authorize_${label}`, ...row });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'pay') {
  const [id, seller, payee, amount, label, expect] = args;
  const { b, nonce } = await withNonce(id, 0, seller, payee, amount, label);
  const want = expect == null ? null : Number(expect);
  const before = (await c.getAccountInfo(AccountAddress.fromBase58(payee))).accountAmount.microCcdAmount;
  const r = await update('pay', b, BigInt(amount), `pay-${label}`, { expectReject: want });
  const after = (await c.getAccountInfo(AccountAddress.fromBase58(payee))).accountAmount.microCcdAmount;
  const row = { label, entrypoint: 'pay', mandate_id: id, nonce, seller, payee, amount_micro: amount, verdict: want == null ? 'green' : 'red', code: want ?? 0, reason: want == null ? undefined : M.ERRORS_V11[want], payee_received_micro: String(after - before), contract_balance_micro: (await view()).balance_micro_ccd, ...summary(r) };
  run.decisions = [...(run.decisions ?? []), row]; step({ step: `pay_${label}`, ...row });
  process.exit(0);
}
if (cmd === 'revoke') {
  const { k } = await synced();
  const s = M.signRevoke({ file: KR, network: NETWORK, contract: run.contract, owner: me(), mandateId: BigInt(args[0]), expectLeaf: k.next_leaf });
  const r = await update('revoke_mandate', Buffer.from(s.param_hex, 'hex'), 0n, `revoke-${args[0]}`);
  step({ step: `revoke_mandate_${args[0]}`, leaf: s.leaf, digest: s.digest, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'rotate') {
  const { k } = await synced();
  const s = M.signRotate({ file: KR, network: NETWORK, contract: run.contract, owner: me(), expectLeaf: k.next_leaf });
  const r = await update('rotate', Buffer.from(s.param_hex, 'hex'), 0n, 'rotate');
  if (r.ok) M.shiftKeyring({ file: KR });
  const nk = await getKey();
  step({ step: 'rotate', old_leaf: s.leaf, new_root: nk.key.root, next_commit: nk.next_commit, epoch: nk.epoch, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'begin-recovery') {
  const kr = M.loadKeyring(KR);
  const r = await update('begin_recovery', Buffer.from(M.beginRecoveryParam({ keyring: kr }), 'hex'), 0n, 'begin-recovery');
  const k = await getKey();
  step({ step: 'begin_recovery', revealed_root: kr.next.root, note: 'no signature: preimage of the committed next key only', recovery: k.recovery, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'cancel-recovery') {
  const { k } = await synced();
  const s = M.signCancelRecovery({ file: KR, network: NETWORK, contract: run.contract, owner: me(), startedAtMs: BigInt(k.recovery.started_at_ms), expectLeaf: k.next_leaf });
  const r = await update('cancel_recovery', Buffer.from(s.param_hex, 'hex'), 0n, 'cancel-recovery');
  step({ step: 'cancel_recovery', leaf: s.leaf, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'finish-recovery') {
  const kr = M.loadKeyring(KR); const k0 = await getKey();
  const ms = Number(k0.recovery.unlock_at_ms) - Date.now(); if (ms > 0) { console.log('timelocked for', ms, 'ms'); process.exit(1); }
  const p = M.finishRecoveryParam({ file: KR, keyring: kr, network: NETWORK, contract: run.contract, owner: me() });
  const r = await update('finish_recovery', Buffer.from(p, 'hex'), 0n, 'finish-recovery');
  if (r.ok) M.shiftKeyring({ file: KR });
  const k = await getKey();
  step({ step: 'finish_recovery', new_root: k.key.root, epoch: k.epoch, next_commit: k.next_commit, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}

// ---------------------------------------------------------------- reference vault
async function getLock(id) {
  const p = Buffer.alloc(8); p.writeBigUInt64LE(BigInt(id));
  const b = rv(await invoke(addr(), `${NAME}.get_lock`, p)); if (b[0] !== 1) return null;
  return { owner: accountFromBytes(b.subarray(1, 33)), amount_micro: String(b.readBigUInt64LE(33)), payable_ref: b.subarray(41, 73).toString('hex'), status: b[81] === 0 ? 'Open' : 'Released' };
}
async function gateDryRun(lockId, seller, payee, leaf, height) {
  const r = await invoke(addr(), `${NAME}.attempt_release`, Buffer.from(M.placeholderRelease({ lockId: BigInt(lockId), seller, payee, leaf, height }), 'hex'));
  return M.decodeOutcome(rv(r));
}
if (cmd === 'lock') {
  const [micro, label] = args;
  const ref = sha(Buffer.from(`PayOnce CPQR-1.1 lock: ${label}`));
  const id = (await view()).next_lock;
  const r = await update('lock', ref, BigInt(micro), `lock-${label}`);
  run.locks = { ...(run.locks ?? {}), [label]: { lock_id: id, amount_micro: micro, payable_ref: ref.toString('hex'), payable_ref_preimage: `PayOnce CPQR-1.1 lock: ${label}` } };
  step({ step: `lock_${label}`, lock_id: id, amount_micro: micro, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'release') {
  const [lockId, seller, payee] = args;
  const { k } = await synced();
  const lock = await getLock(lockId);
  if (!lock || lock.status !== 'Open') { console.log('lock not open', J(lock)); process.exit(1); }
  if (k.next_leaf >= 2 ** k.key.height - 1) { console.log('last leaf reserved for rotate - not signing'); process.exit(1); }
  const g = await gateDryRun(lockId, seller, payee, k.next_leaf, k.key.height);
  if (g.code !== -13) { console.log('gate dry-run', J(g), '- the gate would refuse: NOT signing'); process.exit(1); }
  const s = M.signRelease({ file: KR, network: NETWORK, contract: run.contract, owner: lock.owner, lockId: BigInt(lockId), seller, payee, amountMicro: BigInt(lock.amount_micro), payableRef: lock.payable_ref, expectLeaf: k.next_leaf });
  const r = await update('release', Buffer.from(s.param_hex, 'hex'), 0n, `release-lock-${lockId}`);
  const out = M.decodeOutcome(Buffer.from(r.dry.returnValue.buffer));
  run.releases = [...(run.releases ?? []), { lock_id: lockId, leaf: s.leaf, digest: s.digest, seller, payee, outcome: out, tx: r.hash, param_hex: s.param_hex }];
  step({ step: `release_lock_${lockId}`, leaf: s.leaf, digest: s.digest, seller, payee, gate_dry_run: g, outcome: out, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'attack') {
  // Each attack is dry-run first and sent through attempt_release only if it is refused WITHOUT spending a leaf.
  const [kind, lockId, ...rest] = args;
  const k = await getKey(run.owner ?? me());
  const prev = (run.releases ?? []).find((x) => x.outcome?.outcome === 'released');
  let param, note;
  const lock = await getLock(lockId);
  if (kind === 'replay_exact') { param = prev.param_hex; note = `byte-for-byte replay of our own release ${prev.tx}`; }
  else if (kind === 'forged_sig') { param = M.placeholderRelease({ lockId: BigInt(lockId), seller: rest[0], payee: rest[0], leaf: k.next_leaf, height: k.key.height }); note = 'next unused leaf, VoP-matched payee, forged WOTS+ signature'; }
  else if (kind === 'payee_swap') { const d = Buffer.from(prev.param_hex, 'hex'); const sw = Buffer.from(d); Buffer.from(AccountAddress.fromBase58(rest[0]).decodedAddress).copy(sw, 40); sw.writeBigUInt64LE(BigInt(lockId), 0); param = sw.toString('hex'); note = `our published leaf-${prev.leaf} signature, re-aimed at lock ${lockId} with payee ${rest[0]}`; }
  else if (kind === 'last_leaf') { param = M.placeholderRelease({ lockId: BigInt(lockId), seller: rest[0], payee: rest[0], leaf: 2 ** k.key.height - 1, height: k.key.height }); note = 'release at the reserved last leaf (2^h - 1)'; }
  else { console.log('unknown attack'); process.exit(1); }
  const dry = M.decodeOutcome(rv(await invoke(addr(), `${NAME}.attempt_release`, Buffer.from(param, 'hex'))));
  if (dry.outcome !== 'refused' || dry.leaf_consumed) { console.log(`[${kind}] dry-run ${J(dry)} - NOT sent`); process.exit(1); }
  const r = await update('attempt_release', Buffer.from(param, 'hex'), 0n, `attack-${kind}`);
  const row = { kind, entrypoint: `${NAME}.attempt_release`, lock_id: lockId, lock_amount_micro: lock?.amount_micro, code: dry.code, reason: dry.reason, leaf_consumed: false, note, ...summary(r) };
  run.attacks = [...(run.attacks ?? []), row]; step({ step: `attack_${kind}`, ...row });
  process.exit(0);
}
console.log('unknown command'); process.exit(1);
