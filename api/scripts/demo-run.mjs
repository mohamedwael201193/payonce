// demo-run.mjs — one fresh, real run on the v3 DEMO book (90 s cooling-off) for /demo (GET /api/demo/run).
// Run with PAYONCE_V3_INDEX=<demo book index> (the API spawns it; or a Render one-off job).
// Steps (testnet, real transactions, nothing resubmitted):
//   setup once: seller binds its payee (labelled stand-in name); buyer agent acknowledges it (fee sponsored)
//   1 seller registers a 0.5 CCD invoice for the buyer agent
//   2 buyer agent: check_payee -> Match -> pay_ccd (fee sponsored)                      -> paid
//   3 buyer agent pays the same invoice again                                          -> chain refuses -5 WrongStatus
//   4 impostor: a brand-new account (0 CCD) is put in as payee and accepts (sponsored);
//     check_payee answers for it; an invoice to it is refused by the chain             -> -29 PayeeNotMature
// Writes the DemoRun (frontend/src/demo/demoData.ts shape) to kv demo_run/latest and prints RESULT.
import {
  AccountAddress, ContractAddress, ReceiveName, Parameter, CcdAmount, Energy, TransactionExpiry, Transaction, Payload,
  TransactionHash, ConcordiumHdWallet, buildBasicAccountSigner, getAccountAddress,
} from '@concordium/web-sdk';
import * as sdk from '@concordium/web-sdk';
import { vClient } from '../src/consent.mjs';
import { signers } from '../src/chain-v2.mjs';
import { kvGet, kvPut } from '../src/store.mjs';
import { V3, v3Label, V3_ERRORS, getConfigV3, getPayeeRecord, getPayeeAck, getPayableV3, serProposePayee, serAcceptPayee, serRegisterPayable, serPayableKey } from '../src/vop-chain.mjs';
import { createRelayer } from '../src/relayer.mjs';
import { createVopService } from '../src/vop-service.mjs';
import { verifyPresentationKeyless } from '../src/vop-routes.mjs';
import { legalNameHash, canonicalJson, sha256Hex } from '../src/vop.mjs';
import { OWNER_TOKEN } from '../src/config.mjs';
import { readFileSync } from 'node:fs';

if (String(V3.index) === '13172' && process.env.DEMO_ALLOW_LIVE_BOOK !== '1') { console.log('refusing: demo runs use the 90 s demo book (set PAYONCE_V3_INDEX)'); process.exit(1); }
const J = (o) => JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? v.toString() : v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WP = 'https://wallet-proxy.testnet.concordium.com';
const c = vClient();
const S = await signers();
// Buyer agent = the badged CIS-8004 buyer agent 1488 (4MvdME…, allow-listed; decision in HANDOFF_V15). Was seller2 3ARQvc until 28 Nov.
const SELLER = S.owner; const BUYER = S.sellerB;
const NAME = 'PayOnce Labs';
const STANDIN = { account: SELLER.address, legal_name: NAME, country: 'DK', label: 'TESTNET STAND-IN: this name is declared by PayOnce for its own test account, not proven by a business identity (Test IDP (Business))' };
const routes = await import('../src/vop-routes.mjs');
// Same co-signer registry gate as the API's sponsored path: the payer agent, the seller agent and the payee verdict are read live before the approval is signed.
const relayer = createRelayer({ grpc: async () => c, sponsor: async () => S.owner, book: V3, cosign: routes.cosignPayIntent, cosignGate: routes.cosignGateFor(() => V3, () => vop, () => v3Label()) });
const vop = createVopService({ grpc: async () => c, kv: { get: kvGet, put: kvPut }, verifyPresentation: verifyPresentationKeyless, book: V3 });
const ERR = { '-5': 'WrongStatus', ...V3_ERRORS };
const log = { contract: v3Label(), started_at: new Date().toISOString(), txs: {} };

async function fin(h) {
  const s = JSON.parse(J(await c.waitForTransactionFinalization(TransactionHash.fromHexString(h), 180_000)));
  const sum = s.summary ?? {};
  const rr = sum.rejectReason?.rejectReason ?? sum.rejectReason?.contents?.rejectReason ?? null;
  return { hash: h, ok: !sum.rejectReason, reject: rr != null ? Number(rr) : null, cost_micro: sum.cost ?? null, sponsor: sum.sponsor ?? null };
}
async function send(from, entrypoint, param, { amount = 0n, energy = 20000n, expectReject = false } = {}) {
  const info = await c.getAccountInfo(AccountAddress.fromBase58(from.address));
  const tx = Transaction.updateContract(Payload.updateContract({ amount: CcdAmount.fromMicroCcd(amount), address: ContractAddress.create(V3.index, V3.subindex), receiveName: ReceiveName.fromString(`${V3.name}.${entrypoint}`), message: Parameter.fromBuffer(param) }), Energy.create(energy))
    .addMetadata({ sender: AccountAddress.fromBase58(from.address), nonce: info.accountNonce, expiry: TransactionExpiry.futureMinutes(8) }).build();
  const h = (await c.sendTransaction(await Transaction.signAndFinalize(tx, from.signer))).toString();
  console.log(`[${entrypoint}] ${h}`);
  const r = await fin(h);
  if (!expectReject && !r.ok) throw new Error(`${entrypoint} rejected ${r.reject} (${h})`);
  return r;
}
async function sponsored(from, entrypoint, param, amount = 0n) {
  const p = await relayer.prepare({ sender: from.address, entrypoint, parameter: param.toString('hex'), amount_micro_ccd: amount.toString() });
  const signed = await Transaction.sign(Transaction.signableFromJSON(p.transaction), from.signer);
  const h = (await c.sendTransaction(Transaction.finalize(signed))).toString();
  console.log(`[${entrypoint} sponsored] ${h}`);
  const r = await fin(h);
  if (!r.ok) throw new Error(`${entrypoint} rejected ${r.reject} (${h})`);
  return r;
}
async function ccdMicro(a) { const i = JSON.parse(J(await c.getAccountInfo(AccountAddress.fromBase58(a)))); return BigInt(i.accountAmount?.microCcdAmount ?? i.accountAmount); }

// Lookalike impostors (api/scripts/lookalike-pool.mjs): identity-1 credential slots whose account starts like the real
// payee, used through the account alias whose last characters match it. Reused in rotation (each identity allows only
// 200 accounts); every run re-binds the impostor (new payee version), so the chain refusal is fresh each time.
const POOL = JSON.parse(readFileSync(new URL('./lookalike-pool.json', import.meta.url), 'utf8'));
const POOL_CREDS = new Set(POOL.pool.map((e) => e.cred));
const exists = async (a) => { const ex = await fetch(`${WP}/v0/accBalance/${a}`).then((x) => x.json()).catch(() => null); return !!(ex?.finalizedBalance || ex?.currentBalance); };

async function lookalikeAccount() {
  if (POOL.target !== SELLER.address) throw new Error('lookalike pool was built for a different payee');
  const order = [...POOL.pool].sort((a, b) => b.suffix_match - a.suffix_match || a.cred - b.cred).filter((e, _, all) => e.suffix_match === all[0].suffix_match);
  const n = Number((await kvGet('demo_run', 'lookalike_next'))?.n ?? 0);
  await kvPut('demo_run', 'lookalike_next', { n: n + 1 });
  const e = order[n % order.length];
  const hd = ConcordiumHdWallet.fromSeedPhrase((process.env.CONCORDIUM_WALLET_SEED_PHRASE || '').trim(), 'Testnet');
  const g = (await (await fetch(`${WP}/v0/global`)).json()).value;
  const canonical = getAccountAddress(Buffer.from(hd.getCredentialId(0, 1, e.cred, g)).toString('hex')).address;
  if (canonical !== e.canonical) throw new Error('lookalike pool does not match this wallet');
  const ca = Buffer.from(AccountAddress.fromBase58(canonical).decodedAddress); const al = Buffer.from(AccountAddress.fromBase58(e.alias).decodedAddress);
  if (!ca.subarray(0, 29).equals(al.subarray(0, 29))) throw new Error('lookalike alias is not an alias of its account');
  let meta = await kvGet('demo_run', `lookalike:${e.cred}`);
  let firstUse = false;
  if (!(await exists(canonical))) {
    const d = await deployCred(hd, g, e.cred);
    meta = { deploy_tx: d.deploy_tx, deployed_at: new Date().toISOString() };
    await kvPut('demo_run', `lookalike:${e.cred}`, meta);
    firstUse = true;
  }
  return {
    address: e.alias, canonical, cred: e.cred, deploy_tx: meta?.deploy_tx ?? null, deployed_at: meta?.deployed_at ?? null, first_use: firstUse,
    signer: buildBasicAccountSigner(hd.getAccountSigningKey(0, 1, e.cred).toString('hex')),
    lookalike: { real: SELLER.address, fake: e.alias, same_start: e.prefix_match, same_end: e.suffix_match, alias_of: canonical },
  };
}

/** Recover identity 1 from the testnet IdP and deploy credential `cred` (fee-free credential deployment). */
async function deployCred(hd, g, cred) {
  const ips = await (await fetch(`${WP}/v2/ip_info`)).json();
  const ip = ips.find((x) => x.ipInfo.ipIdentity === 0);
  const req = sdk.createIdentityRecoveryRequestWithKeys({ idCredSec: hd.getIdCredSec(0, 1).toString('hex'), ipInfo: ip.ipInfo, globalContext: g, timestamp: Math.floor(Date.now() / 1000) });
  const rr = await fetch(`${ip.metadata.recoveryStart}?state=${encodeURIComponent(JSON.stringify({ idRecoveryRequest: req }))}`, { redirect: 'follow' });
  const rtext = await rr.text();
  let idObj; try { idObj = JSON.parse(rtext); } catch { throw new Error(`identity recovery: HTTP ${rr.status} ${rtext.slice(0, 160)}`); }
  idObj = idObj.value ?? idObj;
  if (!idObj?.attributeList) throw new Error(`identity recovery: no identity object (HTTP ${rr.status}) ${rtext.slice(0, 160)}`);
  const cdp = sdk.createCredentialPayload({ ipInfo: ip.ipInfo, globalContext: g, arsInfos: ip.arsInfos, idObject: idObj, revealedAttributes: [], credNumber: cred, seedAsHex: hd.seedAsHex, net: 'Testnet', identityIndex: 1 }, sdk.TransactionExpiry.futureMinutes(10));
  const address = sdk.getAccountAddress(cdp.unsignedCdi.credId).address;
  const sig = await sdk.signCredentialTransaction(cdp, hd.getAccountSigningKey(0, 1, cred).toString('hex'));
  const bytes = Buffer.from(sdk.serializeCredentialDeploymentTransactionForSubmission(cdp, [sig]));
  let s; let t = {};
  for (const body of [bytes.subarray(1), bytes]) {
    s = await fetch(`${WP}/v0/submitRawTransaction`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body });
    t = await s.json().catch(() => ({}));
    if (s.ok || !/Parsing input failed/.test(t.errorMessage ?? '')) break;
  }
  if (!s.ok || !t.submissionId) throw new Error(`credential deployment not accepted (${s.status} ${J(t).slice(0, 160)})`);
  for (let i = 0; i < 40; i++) {
    await sleep(4000);
    const st = await fetch(`${WP}/v0/submissionStatus/${t.submissionId}`).then((x) => x.json()).catch(() => ({}));
    if (st.status === 'finalized') { if (st.outcome !== 'success') throw new Error(`credential deployment failed ${J(st).slice(0, 160)}`); break; }
    if (i === 39) throw new Error(`credential deployment not finalized after 160 s (submission ${t.submissionId})`);
  }
  return { address, deploy_tx: t.submissionId };
}

/** A brand-new testnet account, next free credential number. */
async function freshAccount() {
  const hd = ConcordiumHdWallet.fromSeedPhrase((process.env.CONCORDIUM_WALLET_SEED_PHRASE || '').trim(), 'Testnet');
  const g = (await (await fetch(`${WP}/v0/global`)).json()).value;
  const ips = await (await fetch(`${WP}/v2/ip_info`)).json();
  const ip = ips.find((x) => x.ipInfo.ipIdentity === 0);
  const req = sdk.createIdentityRecoveryRequestWithKeys({ idCredSec: hd.getIdCredSec(0, 1).toString('hex'), ipInfo: ip.ipInfo, globalContext: g, timestamp: Math.floor(Date.now() / 1000) });
  const rr = await fetch(`${ip.metadata.recoveryStart}?state=${encodeURIComponent(JSON.stringify({ idRecoveryRequest: req }))}`, { redirect: 'follow' });
  const rtext = await rr.text();
  let idObj; try { idObj = JSON.parse(rtext); } catch { throw new Error(`identity recovery: HTTP ${rr.status} ${rtext.slice(0, 160)}`); }
  idObj = idObj.value ?? idObj;
  if (!idObj?.attributeList) throw new Error(`identity recovery: no identity object (HTTP ${rr.status}) ${rtext.slice(0, 160)}`);
  let cred = Number((await kvGet('demo_run', 'next_cred'))?.n ?? 20);
  for (;; cred++) {
    if (POOL_CREDS.has(cred)) continue;
    const addr = getAccountAddress(Buffer.from(hd.getCredentialId(0, 1, cred, g)).toString('hex')).address;
    const ex = await fetch(`${WP}/v0/accBalance/${addr}`).then((x) => x.json()).catch(() => null);
    if (!(ex?.finalizedBalance || ex?.currentBalance)) break;
  }
  await kvPut('demo_run', 'next_cred', { n: cred + 1 });
  const cdp = sdk.createCredentialPayload({ ipInfo: ip.ipInfo, globalContext: g, arsInfos: ip.arsInfos, idObject: idObj, revealedAttributes: [], credNumber: cred, seedAsHex: hd.seedAsHex, net: 'Testnet', identityIndex: 1 }, sdk.TransactionExpiry.futureMinutes(10));
  const address = sdk.getAccountAddress(cdp.unsignedCdi.credId).address;
  const sig = await sdk.signCredentialTransaction(cdp, hd.getAccountSigningKey(0, 1, cred).toString('hex'));
  const bytes = Buffer.from(sdk.serializeCredentialDeploymentTransactionForSubmission(cdp, [sig]));
  // wallet-proxy wants the block item without the leading version byte; a parse error means nothing was submitted,
  // so the second form is tried only then (never a resubmission of an accepted item).
  let s; let t = {};
  for (const body of [bytes.subarray(1), bytes]) {
    s = await fetch(`${WP}/v0/submitRawTransaction`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body });
    t = await s.json().catch(() => ({}));
    if (s.ok || !/Parsing input failed/.test(t.errorMessage ?? '')) break;
  }
  if (!s.ok || !t.submissionId) throw new Error(`credential deployment not accepted (${s.status} ${J(t).slice(0, 160)})`);
  for (let i = 0; i < 40; i++) {
    await sleep(4000);
    const st = await fetch(`${WP}/v0/submissionStatus/${t.submissionId}`).then((x) => x.json()).catch(() => ({}));
    if (st.status === 'finalized') { if (st.outcome !== 'success') throw new Error(`credential deployment failed ${J(st).slice(0, 160)}`); break; }
    if (i === 39) throw new Error(`credential deployment not finalized after 160 s (submission ${t.submissionId})`);
  }
  return { address, cred, deploy_tx: t.submissionId, signer: buildBasicAccountSigner(hd.getAccountSigningKey(0, 1, cred).toString('hex')) };
}

// cross-process single flight with the API's GET /api/demo/run (and Render one-off jobs)
const lock = await kvGet('demo_run', 'lock');
if (lock?.until_ms > Date.now() && process.env.DEMO_IGNORE_LOCK !== '1') { console.log(`another demo run holds the lock until ${new Date(lock.until_ms).toISOString()}`); process.exit(3); }
await kvPut('demo_run', 'lock', { until_ms: Date.now() + 12 * 60_000, pid: process.pid, started_at: log.started_at });
let step = 'setup';
// shown live on /demo: hashes are written as they land
const progress = (k, h) => { if (k) log.txs[k] = h; return kvPut('demo_run', 'progress', { started_at: log.started_at, at: new Date().toISOString(), step, txs: { ...log.txs } }).catch(() => {}); };
process.on('uncaughtException', async (e) => { await fail(e); });
process.on('unhandledRejection', async (e) => { await fail(e); });
async function fail(e) {
  const err = { at: new Date().toISOString(), step, error: String(e?.message ?? e).slice(0, 500), txs: log.txs };
  console.error('DEMO_RUN_FAILED', J(err));
  await kvPut('demo_run', 'last_error', err).catch(() => {});
  await kvPut('demo_run', 'lock', { until_ms: 0 }).catch(() => {});
  process.exit(1);
}

// ---- setup (idempotent): seller's payee bound + matured; buyer agent's acknowledgment current ----
log.config = await getConfigV3(c);
let rec = await getPayeeRecord(c, SELLER.address, SELLER.address);
if (!rec) {
  await kvPut('vop_standin', SELLER.address, STANDIN);
  const identity = { kind: 1, idp_index: 0, legal_name_hash: legalNameHash(NAME), country: 'DK', proof_anchor: sha256Hex(canonicalJson(STANDIN)), anchor_tx: null };
  await progress('bind', (await send(SELLER, 'propose_payee', serProposePayee({ payee: SELLER.address, agent_token: OWNER_TOKEN, identity }))).hash);
  rec = await getPayeeRecord(c, SELLER.address, SELLER.address);
}
while (Date.now() < rec.mature_at_ms + 3000) await sleep(5000);
let chk = await vop.check({ seller: SELLER.address, payee: SELLER.address, legal_name: NAME, buyer: BUYER.address });
if (!chk.buyer_ack?.current) {
  await progress('ack', (await sponsored(BUYER, 'acknowledge_payee', Buffer.from(chk.acknowledge.parameter, 'hex'))).hash);
  chk = await vop.check({ seller: SELLER.address, payee: SELLER.address, legal_name: NAME, buyer: BUYER.address });
}
if (!chk.payable || !chk.buyer_ack?.current) throw new Error(`setup: not payable (${chk.verdict}, ack ${J(chk.buyer_ack)})`);
if (await ccdMicro(BUYER.address) < 30_000_000n) throw new Error('buyer agent below 30 CCD: top up before demo runs');

step = 'invoice';
// ---- 1 invoice ----
const id = Number((await kvGet('demo_run', 'next_id'))?.n ?? 100);
await kvPut('demo_run', 'next_id', { n: id + 2 });
const AMOUNT = 500_000n; const due = Date.now() + 7 * 864e5;
await progress('register', (await send(SELLER, 'register_payable', serRegisterPayable({ payable_id: id, payee: SELLER.address, amount: AMOUNT, asset: 'CCD', due_ms: due, doc_hash: sha256Hex(`payonce demo invoice ${id} ${NAME} ${Date.now()}`), agent_token: OWNER_TOKEN, expected_payer: BUYER.address, legal_ref: null }))).hash);
// ---- 2 pay once (sponsored fee) ----
const paid = await sponsored(BUYER, 'pay_ccd', serPayableKey({ seller: SELLER.address, payable_id: id }), AMOUNT);
await progress('pay', paid.hash);
// ---- 3 pay again: the chain refuses ----
const again = await send(BUYER, 'pay_ccd', serPayableKey({ seller: SELLER.address, payable_id: id }), { amount: AMOUNT, energy: 6000n, expectReject: true });
await progress('pay_again', again.hash);
step = 'impostor_account';
// ---- 4 impostor ----
const imp = process.env.DEMO_FRESH_IMPOSTOR === '1' ? await freshAccount() : await lookalikeAccount();
step = 'impostor_bind';
const impStandin = { account: imp.address, legal_name: NAME, country: 'DK', label: 'IMPOSTOR: claims the seller name; no proof' };
const impIdentity = { kind: 1, idp_index: 0, legal_name_hash: legalNameHash(NAME), country: 'DK', proof_anchor: sha256Hex(canonicalJson(impStandin)), anchor_tx: null };
await progress('impostor_propose', (await send(SELLER, 'propose_payee', serProposePayee({ payee: imp.address, agent_token: OWNER_TOKEN, identity: impIdentity }))).hash);
const impRec = await getPayeeRecord(c, SELLER.address, imp.address);
await progress('impostor_accept', (await sponsored(imp, 'accept_payee', serAcceptPayee({ seller: SELLER.address, version: impRec.version, proof_anchor: impIdentity.proof_anchor }))).hash);
log.impostor_ccd_micro = String(await ccdMicro(imp.address));
step = 'impostor_check';
const impCheck = await vop.check({ seller: SELLER.address, payee: imp.address, legal_name: NAME, buyer: BUYER.address });
await progress('impostor_register', (await send(SELLER, 'register_payable', serRegisterPayable({ payable_id: id + 1, payee: imp.address, amount: AMOUNT, asset: 'CCD', due_ms: due, doc_hash: sha256Hex(`payonce demo impostor invoice ${id + 1} ${Date.now()}`), agent_token: OWNER_TOKEN, expected_payer: BUYER.address, legal_ref: null }))).hash);
const impPay = await send(BUYER, 'pay_ccd', serPayableKey({ seller: SELLER.address, payable_id: id + 1 }), { amount: AMOUNT, energy: 6000n, expectReject: true });
await progress('impostor_pay', impPay.hash);

const verdictWord = { MATCH: 'Match', CLOSE_MATCH: 'Close match', NO_MATCH: 'No match', UNVERIFIED: 'Verification not possible' };
const run = {
  live: true,
  generated_at: new Date().toISOString(),
  label: `Fresh run on the v3 demo book ${v3Label()} (cooling-off 90 s; production 24 h+). Testnet. "PayOnce Labs" is a labelled testnet stand-in name.`,
  invoice: { amount: '0.5 CCD', due: new Date(due).toISOString().slice(0, 10) },
  good: { account: SELLER.address, ticks: [`${verdictWord[chk.verdict]}: ${NAME} (testnet stand-in)`, `Payee bound on chain, v${chk.subject.book.version}`, 'Cooling-off over', 'Acknowledged on chain by the buyer agent'] },
  paid: { hash: paid.hash },
  impostor: {
    account: imp.address,
    headline: imp.lookalike
      ? `${verdictWord[impCheck.verdict]}: a lookalike account (same first ${imp.lookalike.same_start} and last ${imp.lookalike.same_end} characters as the real payee, 0 CCD${imp.first_use ? ', brand-new' : ''}) claims "${NAME}". Nothing sent.`
      : `${verdictWord[impCheck.verdict]}: a brand-new account (0 CCD) claims "${NAME}". Nothing sent.`,
    lookalike: imp.lookalike ?? null,
    refusal: impPay.reject != null ? { code: impPay.reject, name: ERR[String(impPay.reject)] ?? 'Rejected', hash: impPay.hash } : null,
  },
  again: { code: again.reject ?? 0, name: ERR[String(again.reject)] ?? 'Rejected', hash: again.hash },
  detail: {
    ...log, payable_id: id, impostor_payable_id: id + 1, check: { verdict: chk.verdict, payable: chk.payable, evidence_hash: chk.evidence_hash },
    impostor_check: { verdict: impCheck.verdict, payable: impCheck.payable, reasons: impCheck.reasons },
    impostor_account: { address: imp.address, canonical: imp.canonical ?? imp.address, credential: `credential ${imp.cred}`, deploy_tx: imp.deploy_tx, deployed_at: imp.deployed_at ?? null, first_use: imp.first_use ?? true, note: imp.lookalike ? 'account alias (same account, last 3 address bytes chosen) of a seed account picked so the address looks like the real payee; reused in rotation and re-bound every run' : null },
    paid_fee: { sponsor: paid.sponsor }, again_reject: again.reject, impostor_reject: impPay.reject,
  },
};
await kvPut('demo_run', 'latest', run);
await kvPut('demo_run', 'lock', { until_ms: 0 });
console.log('RESULT', J(run));
process.exit(0);
