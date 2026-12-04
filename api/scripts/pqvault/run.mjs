// CPQR-1 operator runbook (Concordium TESTNET). One subcommand per step; every send is dry-run first and
// sent once (see chain.mjs). Public results are merged into docs/proof/cpqr1-testnet-run.json.
//   node run.mjs status
//   node run.mjs deploy <module.wasm.v1>
//   CONFIRM=1 node run.mjs init <moduleRef> <bookIndex>
//   node run.mjs ack <bookIndex> <paramHex>                (v3 acknowledge_payee, the VoP Match record)
//   node run.mjs keygen                                     (secret key file: CPQR_KEY_FILE, mode 600, never in git)
//   node run.mjs register
//   node run.mjs lock <microCcd> <label>
//   node run.mjs release <lockId> <seller> <payee>          (strict release, our own PQ signature)
//   node run.mjs attack <kind> [...]                        (attempt_release: refusal recorded on chain)
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { AccountAddress, ContractAddress, ReceiveName, Parameter, CcdAmount, Energy, Transaction, Payload, ModuleReference, ContractName } from '@concordium/web-sdk';
import { client, operator, operatorAddress, send, J, hex } from './chain.mjs';
import * as P from '../../../packages/payonce-pq-verify/src/cpqr.mjs';
const VAULT_NAME = 'concordium_pq_vault';

const RUN = new URL('../../../docs/proof/cpqr1-testnet-run.json', import.meta.url);
const KEY = process.env.CPQR_KEY_FILE;
const run = fs.existsSync(RUN) ? JSON.parse(fs.readFileSync(RUN, 'utf8')) : { network: 'testnet', steps: [] };
const save = () => fs.writeFileSync(RUN, JSON.stringify(run, null, 2) + '\n');
const step = (o) => { run.steps.push({ at: new Date().toISOString(), ...o }); save(); };
const c = client();
const [cmd, ...args] = process.argv.slice(2);
const vaultAddr = () => { if (!run.vault) throw new Error('no vault yet'); const [i, s] = run.vault.match(/\d+/g).map(BigInt); return ContractAddress.create(i, s); };
const sha = (b) => createHash('sha256').update(b).digest();

async function invoke(contract, method, paramBuf, amountMicro = 0n, invoker = operatorAddress()) {
  return c.invokeContract({ contract, method: ReceiveName.fromString(method), parameter: Parameter.fromBuffer(paramBuf), amount: CcdAmount.fromMicroCcd(amountMicro), invoker: AccountAddress.fromBase58(invoker) });
}
const rejectCode = (r) => r?.reason?.rejectReason ?? r?.reason?.rejectReason?.value ?? null;
async function update(contract, method, paramBuf, amountMicro, label, { allowReject = false } = {}) {
  const dry = await invoke(contract, method, paramBuf, amountMicro);
  if (dry.tag !== 'success' && !allowReject) { console.log(`[${label}] dry-run would reject: ${J(dry.reason)} - not sent`); process.exit(1); }
  const used = BigInt(dry.usedEnergy?.value ?? dry.usedEnergy ?? 20000);
  const nrg = used + used / 3n + 1000n;
  const op = operator();
  const r = await send(c, op, (header) => Transaction.updateContract(Payload.updateContract({ amount: CcdAmount.fromMicroCcd(amountMicro), address: contract, receiveName: ReceiveName.fromString(method), message: Parameter.fromBuffer(paramBuf) }), Energy.create(nrg)).addMetadata(header).build(), label);
  return { ...r, dry };
}
function summary(r) {
  const sum = r.sum ?? {};
  const evs = (sum.events ?? []).flatMap((e) => (e.events ?? []).map((x) => (typeof x === 'string' ? x : x?.toString?.() ?? J(x))));
  return { tx: r.hash, ok: r.ok, block: r.s?.outcome?.blockHash, energy: sum.energyCost, cost_micro_ccd: sum.cost, reject: sum.rejectReason ? J(sum.rejectReason).slice(0, 300) : undefined, events_hex: evs.length ? evs : undefined };
}
async function viewVault() {
  const v = await invoke(vaultAddr(), 'concordium_pq_vault.view', Buffer.alloc(0));
  const b = Buffer.from(v.returnValue.buffer);
  return { book: `<${b.readBigUInt64LE(0)},${b.readBigUInt64LE(8)}>`, next_lock: String(b.readBigUInt64LE(16)), locks: String(b.readBigUInt64LE(24)), releases: String(b.readBigUInt64LE(32)), refused_attempts: String(b.readBigUInt64LE(40)), rotations: String(b.readBigUInt64LE(48)), balance_micro_ccd: String(b.readBigUInt64LE(56)) };
}
async function viewKey(owner = operatorAddress()) {
  const v = await invoke(vaultAddr(), 'concordium_pq_vault.get_key', Buffer.from(AccountAddress.fromBase58(owner).decodedAddress));
  const b = Buffer.from(v.returnValue.buffer);
  if (b[0] !== 1) return null;
  return { alg: b[1], root: b.subarray(2, 34).toString('hex'), seed: b.subarray(34, 66).toString('hex'), height: b[66], next_leaf: b.readUInt32LE(67) };
}
async function viewLock(id) {
  const p = Buffer.alloc(8); p.writeBigUInt64LE(BigInt(id));
  const v = await invoke(vaultAddr(), 'concordium_pq_vault.get_lock', p);
  const b = Buffer.from(v.returnValue.buffer);
  if (b[0] !== 1) return null;
  return { owner: P.accountFromBytes(b.subarray(1, 33)), amount_micro_ccd: String(b.readBigUInt64LE(33)), payable_ref: b.subarray(41, 73).toString('hex'), status: b[81] === 0 ? 'Open' : 'Released' };
}

if (cmd === 'status') {
  const info = await c.getAccountInfo(AccountAddress.fromBase58(operatorAddress()));
  console.log('operator CCD', Number(info.accountAmount.microCcdAmount) / 1e6);
  if (run.vault) { console.log('vault', run.vault, J(await viewVault())); console.log('key', J(await viewKey())); for (const id of args) console.log('lock', id, J(await viewLock(id))); }
  process.exit(0);
}
if (cmd === 'deploy') {
  const file = fs.readFileSync(args[0]);
  const ref = sha(file).toString('hex');
  try { await c.getModuleSource(ModuleReference.fromHexString(ref)); console.log('module already on chain', ref); run.module_ref = ref; save(); process.exit(0); }
  catch (e) { if (!/NOT_FOUND|not found/i.test(`${e?.code} ${e?.message}`)) { console.log('module lookup failed (not NOT_FOUND):', e?.code, '- not deploying'); process.exit(1); } }
  const wasm = file.subarray(8);
  const r = await send(c, operator(), (header) => Transaction.deployModule({ source: new Uint8Array(wasm), version: 1 }).addMetadata(header).build(), 'deploy-module');
  run.module_ref = ref; run.module_file_sha256 = ref; step({ step: 'deploy_module', module_ref: ref, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'init') {
  if (process.env.CONFIRM !== '1') { console.log('CONFIRM=1 required'); process.exit(1); }
  const [ref, bookIdx] = args;
  const p = Buffer.alloc(16); p.writeBigUInt64LE(BigInt(bookIdx), 0);
  const r = await send(c, operator(), (header) => Transaction.initContract({ amount: CcdAmount.fromMicroCcd(0n), moduleRef: ModuleReference.fromHexString(ref), initName: ContractName.fromString('concordium_pq_vault'), param: Parameter.fromBuffer(p) }, Energy.create(30000n)).addMetadata(header).build(), 'init-vault');
  const idx = r.sum?.contractInitialized?.address?.index ?? null;
  if (idx !== null) { run.vault = `<${idx},0>`; run.book = `<${bookIdx},0>`; }
  step({ step: 'init_vault', vault: run.vault, book: run.book, ...summary(r) });
  process.exit(idx === null ? 1 : 0);
}
if (cmd === 'ack') {
  const [bookIdx, paramHex] = args;
  const r = await update(ContractAddress.create(BigInt(bookIdx), 0n), 'payable_registry_v3.acknowledge_payee', Buffer.from(paramHex, 'hex'), 0n, 'v3-acknowledge-match');
  step({ step: 'v3_acknowledge_payee_match', book: `<${bookIdx},0>`, param_hex: paramHex, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'keygen') {
  if (!KEY) throw new Error('CPQR_KEY_FILE required');
  if (fs.existsSync(KEY)) { console.log('key exists; public:', J(P.publicOf(P.loadKey(KEY)))); process.exit(0); }
  const t0 = Date.now();
  const k = P.keygen({ height: Number(process.env.CPQR_HEIGHT ?? 10) });
  P.saveKey(KEY, k.secret);
  run.pq_public_key = k.public; save();
  console.log('CPQR-1 public key', J(k.public), 'tree built in', Date.now() - t0, 'ms');
  process.exit(0);
}
if (cmd === 'register') {
  const k = P.loadKey(KEY);
  if (await viewKey()) { console.log('already registered'); process.exit(1); }
  // Proof of possession with leaf 0 (write-ahead: the key file advances to leaf 1 before anything is sent).
  const reg = P.signRegister({ file: KEY, vault: run.vault, owner: operatorAddress() });
  const r = await update(vaultAddr(), 'concordium_pq_vault.register_pq_key', Buffer.from(reg.param_hex, 'hex'), 0n, 'register-pq-key');
  run.pq_public_key = P.publicOf(k);
  step({ step: 'register_pq_key', alg: 1, root: k.root, seed: k.seed, height: k.height, pop_digest: reg.digest, param_bytes: reg.param_hex.length / 2, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'lock') {
  const [micro, label] = args;
  const ref = sha(Buffer.from(`PayOnce CPQR-1 lock: ${label}`));
  const before = await viewVault();
  const r = await update(vaultAddr(), 'concordium_pq_vault.lock', ref, BigInt(micro), `lock-${label}`);
  const id = before.next_lock;
  run.locks = { ...(run.locks ?? {}), [label]: { lock_id: id, amount_micro_ccd: micro, payable_ref: ref.toString('hex'), payable_ref_preimage: `PayOnce CPQR-1 lock: ${label}` } };
  step({ step: `lock_${label}`, lock_id: id, amount_micro_ccd: micro, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}

// --- release / attacks share the gate pre-check ---
const DUMMY_SIG = Array.from({ length: 67 }, (_, i) => sha(Buffer.from(`CPQR-1 dummy sig ${i}`)));
const dummyPath = (h) => Array.from({ length: h }, (_, i) => sha(Buffer.from(`CPQR-1 dummy path ${i}`)));
async function attemptCode(paramBuf) {
  const dry = await invoke(vaultAddr(), 'concordium_pq_vault.attempt_release', paramBuf);
  if (dry.tag !== 'success') return { dry_tag: dry.tag, reason: J(dry.reason) };
  const b = Buffer.from(dry.returnValue.buffer);
  return b[0] === 0 ? { released: true } : { code: b.readInt32LE(1), name: P.ERRORS[b.readInt32LE(1)] };
}

if (cmd === 'release') {
  const [lockId, seller, payee] = args;
  const key = P.loadKey(KEY);
  const onchain = await viewKey();
  if (!onchain || onchain.root !== key.root || onchain.next_leaf !== key.next_leaf) { console.log('key state mismatch with chain', J(onchain), key.next_leaf, '- STOP'); process.exit(1); }
  const lock = await viewLock(lockId);
  if (!lock || lock.status !== 'Open') { console.log('lock not open', J(lock)); process.exit(1); }
  // Gate pre-check with a dummy signature: every non-signature check runs before the signature check, so
  // -13 BadSignature here means all gates pass. Only then is a real one-time signature produced.
  const pre = await attemptCode(P.encodeReleaseParam({ lockId: BigInt(lockId), seller, payee, leaf: key.next_leaf, sig: DUMMY_SIG, path: dummyPath(key.height) }));
  if (pre.code !== -13) { console.log('gate pre-check did not reach the signature check:', J(pre), '- not signing'); process.exit(1); }
  const s = P.signRelease({ file: KEY, vault: run.vault, owner: lock.owner, lockId: BigInt(lockId), seller, payee, amountMicroCcd: BigInt(lock.amount_micro_ccd), payableRef: lock.payable_ref, leaf: onchain.next_leaf });
  // Optional, before our real release: the payee-swap attack on THIS signature (payee -> the lock owner,
  // the refund path with no VoP gate). Must be refused -13; it is recorded on chain by attempt_release.
  if (process.env.SWAP_ATTACK_TO) {
    const d = P.decodeReleaseParam(s.param_hex);
    const swapped = P.encodeReleaseParam({ ...d, seller: process.env.SWAP_ATTACK_TO, payee: process.env.SWAP_ATTACK_TO });
    const pre2 = await attemptCode(swapped);
    if (pre2.released || pre2.code !== -13) { console.log('payee-swap dry-run unexpected', J(pre2), '- not sent'); }
    else {
      const ra = await update(vaultAddr(), 'concordium_pq_vault.attempt_release', swapped, 0n, 'attack-payee_swap');
      const row = { kind: 'payee_swap', entrypoint: 'concordium_pq_vault.attempt_release', lock_id: lockId, expected_code: -13, expected: 'BadSignature', note: `our valid leaf-${s.leaf} signature for payee ${payee}, payee swapped to ${process.env.SWAP_ATTACK_TO} (the lock owner: refund path, no VoP gate needed)`, ...summary(ra) };
      run.attacks = [...(run.attacks ?? []), row]; step({ step: 'attack_payee_swap', ...row });
    }
  }
  const r = await update(vaultAddr(), 'concordium_pq_vault.release', Buffer.from(s.param_hex, 'hex'), 0n, `release-lock-${lockId}`);
  run.releases = [...(run.releases ?? []), { lock_id: lockId, leaf: s.leaf, digest: s.digest, payee, tx: r.hash, param_bytes: s.param_bytes, param_hex: s.param_hex }];
  step({ step: `release_lock_${lockId}`, leaf: s.leaf, digest: s.digest, payee, seller, param_bytes: s.param_bytes, ...summary(r) });
  process.exit(r.ok ? 0 : 1);
}

if (cmd === 'attack') {
  // Each attack: build the param, dry-run it, and send ONLY if the dry-run says Refused (never a release).
  const [kind, lockId, ...rest] = args;
  const key = await viewKey();
  const prev = (run.releases ?? [])[0];
  let param, expect, note, strict = false;
  const DEVMO = rest[0];
  if (kind === 'replay_exact') { param = Buffer.from(prev.param_hex, 'hex'); expect = -8; note = `byte-for-byte replay of our own release tx ${prev.tx}`; }
  else if (kind === 'replay_leaf') { const d = P.decodeReleaseParam(prev.param_hex); param = P.encodeReleaseParam({ ...d, lockId: BigInt(lockId) }); expect = -9; note = `our published leaf-${d.leaf} signature re-aimed at lock ${lockId}`; }
  else if (kind === 'forged_sig') { param = P.encodeReleaseParam({ lockId: BigInt(lockId), seller: DEVMO, payee: DEVMO, leaf: key.next_leaf, sig: DUMMY_SIG, path: dummyPath(key.height) }); expect = -13; note = 'next unused leaf, VoP-matched payee, forged WOTS+ signature'; }
  else if (kind === 'forged_sig_strict') { param = P.encodeReleaseParam({ lockId: BigInt(lockId), seller: DEVMO, payee: DEVMO, leaf: key.next_leaf, sig: DUMMY_SIG.map((x) => sha(x)), path: dummyPath(key.height) }); expect = -13; strict = true; note = 'same forgery through the strict `release` entrypoint: the transaction is rejected'; }
  else if (kind === 'wrong_leaf') { param = P.encodeReleaseParam({ lockId: BigInt(lockId), seller: DEVMO, payee: DEVMO, leaf: key.next_leaf + 5, sig: DUMMY_SIG, path: dummyPath(key.height) }); expect = -10; note = `leaf ${key.next_leaf + 5} instead of the next unused leaf ${key.next_leaf}`; }
  else if (kind === 'no_vop_match') { param = P.encodeReleaseParam({ lockId: BigInt(lockId), seller: rest[1], payee: rest[1], leaf: key.next_leaf, sig: DUMMY_SIG, path: dummyPath(key.height) }); expect = -15; note = `payee ${rest[1]} has no VoP Match in the book (refused before any signature check)`; }
  else { console.log('unknown attack'); process.exit(1); }
  const pre = await attemptCode(param);
  if (pre.released || pre.code !== expect) { console.log(`[${kind}] dry-run gave ${J(pre)}, expected ${expect} - NOT sent`); process.exit(1); }
  const method = strict ? 'concordium_pq_vault.release' : 'concordium_pq_vault.attempt_release';
  const r = await update(vaultAddr(), method, param, 0n, `attack-${kind}`, { allowReject: strict });
  const row = { kind, entrypoint: method, lock_id: lockId, expected_code: expect, expected: P.ERRORS[expect], note, ...summary(r) };
  run.attacks = [...(run.attacks ?? []), row];
  step({ step: `attack_${kind}`, ...row });
  process.exit(0);
}
console.log('unknown command'); process.exit(1);
