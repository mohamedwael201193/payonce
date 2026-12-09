// PayOnce v3 payee book on Concordium MAINNET <10115,0>: the same verifiable module as the testnet books
// (8641046e…), initialised against the official mainnet CIS-8004 registry <10082,0>. Non-custodial: pay_ccd forwards
// the amount to the bound payee in the same transaction; the contract balance stays 0.
//   GET /api/mainnet/book                 live reads: config, payee binding, the open payable, registry agent #5729, contract balance
//   GET /api/mainnet/tx/:hash             mainnet transaction status (wallet-proxy), for the site's wallet flow
//   POST /api/mainnet/pay/check {payer}   the co-signer gate, read-only: mainnet registry + book reads and a pay_ccd dry run
import { AccountAddress, BlockHash, CcdAmount, ContractAddress, Energy, Parameter, ReceiveName, VerifiablePresentationV1 } from '@concordium/web-sdk';
import { createVopService, VopError } from './vop-service.mjs';
import { getEmbeddedModuleSchema, getUpdateContractParameterSchema, deserializeTypeValue, serializeTypeValue, ContractName, EntrypointName } from '@concordium/web-sdk';
import { readFileSync } from 'node:fs';
import { kvGet, kvPut } from './store.mjs';
import { mainnetGrpc, checkMainnet } from './vop-mainnet.mjs';
import { getConfigV3, getPayableV3, getPayeeRecord, serPayableKey, bookAt } from './vop-chain.mjs';
import { parseAgentOf } from './badge-only.mjs';
import { txLinks } from './network.mjs';

const WP = 'https://wallet-proxy.mainnet.concordium.software/v0';
const SELLER = '3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo';
export const MAINNET_BOOK = Object.freeze({
  contract: '<10115,0>', index: 10115, subindex: 0, name: 'payable_registry_v3',
  module_ref: '8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946',
  registry: '<10082,0>', agent_token: 5729, seller: SELLER, payee: SELLER,
  init: { cis8004: '<10082,0>', reservation_secs: 3600, cooling_off_secs: 60 },
  payable: { payable_id: 2, amount_micro_ccd: '10000', asset: 'CCD', doc: '/proofs/mainnet/invoice_2.txt', doc_sha256: 'c5e2531682b1f0a4f49c61f913d04121a2a2aa85ac520958a113210c60c90596', due: '2026-12-23T17:50:00Z', earlier: { payable_id: 1, doc: '/proofs/mainnet/invoice_1.txt', note: 'registered against payee version 1' } },
  payee_record: { url: '/api/vop/check?network=mainnet&payee=3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo&name=', kind: 'identity name proof (Concordium V&A V1, verified by the mainnet node)', proof_anchor: 'ca4ba7b657c4b6cd7fff4d7717349b7e619c53bce9325257c2696290f073a82c', identity_kind: 2, idp_index: 2, version: 2, first_record: { url: '/proofs/mainnet/payee_record_3zs9.json', sha256: 'b617e0a8418e60ea332522d88e0146802ec320d8c3789acee9351d1976050d0a' } },
  txs: Object.freeze([
    { step: 'deploy_module', tx: 'a450ab3a27769ece52fa81a3fd4f4fd2dcdbef7024a53f73b81912cbd5172751', block: 'ccce2e1b5065082f9183fb6f281c07d6d4a05355f17faf5cd3915806786f04b3', cost_micro_ccd: '1128161378' },
    { step: 'init_contract', tx: '843b40ae2aa3432d3bf63cbdc7ca8676b4cd75890dfaaeb3dd42bf5352686ade', block: '923cf6066ad480d2d4955fde3d7ad61e1ee7eeaeb5fc05b46406b6a069589adb', cost_micro_ccd: '11365084' },
    { step: 'propose_payee (self payee, bound by the seller signature)', tx: 'c98aeebfc93314b7507399a0f93788096299b003f9af43271535a7495f3c7d9d', block: 'b7a4029a8ee7e8a596342464e85d57afb5b8058be1814a24f30314caaf897c04', cost_micro_ccd: '23118633' },
    { step: 'register_payable #1 (0.01 CCD)', tx: '291fb5472e6a7aaabd10c2fb21b5932a93d6b7c63b47c287175be03448cf1b6a', block: '684da6da40438117f3c3cc3c5b60ccca73db5dafcae555c63957345a2e07fd33', cost_micro_ccd: '20827687' },
    { step: 'anchor: PQ history root #34, which contains the post-quantum record of the test payment (registry metadata payonce.pq_history_root, fee sponsored)', tx: '0dba82f0c37e57d7bcb05bfff72285dcb5a92a842b626e81b3544651feb1170d', block: '979367a4c7a5700ef6bdb2eb086141a93bbacecb5aee075f470dee20d0f79a25', cost_micro_ccd: '0' },
    { step: 'anchor: PQ history root #31, anchored after the test payment was finalized (registry metadata payonce.pq_history_root, fee sponsored)', tx: 'fefb401461ca9a781c6dd49faabe0cead68742a444ffa4a516c7fbfcdf36316d', block: '17dea84fa16545fb65e7acdebed740bac01bc3f0d2e1cd034531020f119490df', cost_micro_ccd: '0' },
    { step: 'anchor: PQ history root #20 (registry metadata payonce.pq_history_root, fee sponsored)', tx: '0da803c3ad5fc3e891fcd991e1849e9e438da62a8986a4bca5e46abfd901bf6f', block: 'b210a9f7bdb009ffa452f2c7d3f9121aeec2d71bd34c2845e7655fc139c949a8', cost_micro_ccd: '0' },
    { step: 'anchor: PQ public keys (registry metadata payonce.pq_keys, fee sponsored)', tx: '249ef95de6ab8f15400a360e7c243aec8fab3082ad01c7e6b76d5b9125ea7973', block: '5d02503f249d2f564d0eb1c363f1fb6e09d43a53b8e27e92019d68a915b7a950', cost_micro_ccd: '0' },
    { step: 'anchor: payee book record and invoice hashes (registry metadata payonce.payee_book, fee sponsored)', tx: 'fea0002b4cf3bf9142964e9ddfe430d7f961c684c2341a3694e1e204b8250ef5', block: 'b7f37d45add281da06e2ef919053b0e7165c3dd410e1603f33fb1294c4ee4baf', cost_micro_ccd: '0' },
    { step: 'name proof request anchored (V&A V1, identity name proof)', tx: '819e8f5ee4d85e86ceccfa9e232158e451f04322bd4a5fcd88a60402dfbfcc82', block: 'aa48b9b3ef1ddf873c4967f63c9a675b7a94cd82a2db436adbd43ba88d6c6ac7', cost_micro_ccd: '6137706' },
    { step: 'propose_payee v2 (payee bound by its identity name proof)', tx: 'a6b746f649224bb1e0534d94c146f15c57b9d50764ca5829f3817745d27838f1', block: '93279263225fb8b80bf539003d290b2be693c5be3707728d901666b1a4d4b7e4', cost_micro_ccd: '24409026' },
    { step: 'register_payable #2 (0.01 CCD)', tx: '96c5855ddefe75286258b2db0d9052ecd132d0f93b50c56e88ef90e815e2e0f2', block: 'd44682baa46061131218312a85af82bb746b6f094156182a6fb7ec8dcb31592e', cost_micro_ccd: '22363125' },
    { step: 'acknowledge_payee (payer 2wkG…, invoice #2 gate)', tx: 'cbb9ff9e667e8a33f5dd8a250a995030223031ed945a357eb41e1681bad09e60', block: 'e878d9d62990a635babc751d00baccbd25013be7366d521c500bae262008b3df', cost_micro_ccd: '14855654' },
    { step: 'pay_ccd invoice #2, 0.01 CCD: test payment from a separate account (payer 2wkG…)', tx: 'd605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3', block: 'b4669c032734116e5d2c256460bdae16b2dacb2fff246c96bbcc089691f911cf', cost_micro_ccd: '24918833' },
  ].map((t) => Object.freeze({ ...t, links: txLinks('mainnet', t.tx) }))),
  instance_url: 'https://ccdexplorer.io/mainnet/instance/10115/0',
});
const BOOK = bookAt(10115, 0);

/** Verify a V1 presentation with the MAINNET node (retries the node's busy answers; 'transient' is not a verdict). */
export async function verifyPresentationMainnet({ version, presentation }, { grpc = mainnetGrpc } = {}) {
  if (version === 'v0') return { ok: false, reason: 'mainnet accepts V1 presentations' };
  let pres;
  try { pres = VerifiablePresentationV1.fromJSON(presentation); } catch (e) { return { ok: false, reason: `malformed V1 presentation (${String(e?.message ?? e).slice(0, 80)})` }; }
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await VerifiablePresentationV1.verifyWithNode(pres, grpc(), 'Mainnet');
      if (r?.type === 'success') return { ok: true };
      last = { ok: false, reason: String(r?.error?.message ?? r?.error ?? 'node verification failed').slice(0, 200) };
    } catch (e) { last = { ok: false, reason: String(e?.message ?? e).slice(0, 200) }; }
    if (!/429|UNAVAILABLE|RESOURCE_EXHAUSTED|ECONNRESET|ETIMEDOUT/.test(last.reason)) return last;
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  return { ...last, transient: true };
}

/** check_payee against the mainnet payee book <10115,0>: same service and decision function as testnet. */
export const mainnetVop = createVopService({ grpc: async () => mainnetGrpc(), kv: { get: kvGet, put: kvPut }, verifyPresentation: verifyPresentationMainnet, network: 'Mainnet', book: BOOK });

/** The book answer when the payee has a record in the mainnet book; null otherwise (the identity check answers). */
export async function mainnetBookCheck(input, { grpc = mainnetGrpc } = {}) {
  const payee = String(input?.payee ?? ''); const seller = String(input?.seller || payee);
  if (!ADDR.test(payee) || !ADDR.test(seller)) return null;
  const rec = await getPayeeRecord(grpc(), seller, payee, BOOK).catch(() => null);
  if (!rec) return null;
  const [r, idr] = await Promise.all([mainnetVop.check({ ...input, seller, payee }), checkMainnet({ payee, name: input?.name ?? input?.legal_name }).catch(() => null)]);
  // The same account's identity read (provider, registry agents) next to the book answer.
  const ids = idr?.subject ?? {};
  const subject = { ...r.subject, identity_providers: ids.identity_providers ?? [], registry_agents_owned: ids.registry_agents_owned ?? null, source: ids.source ?? 'node' };
  return { ...r, subject, identity_kind: r.identity_kind ?? idr?.identity_kind ?? null, network: 'mainnet', mode: 'payee_book', book: MAINNET_BOOK.contract };
}
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{50,51}$/;
const canon = (a) => Buffer.from(AccountAddress.fromBase58(a).decodedAddress).subarray(0, 29).toString('hex');
const json = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? x.toString() : x)));

async function finalizedBlock(c) {
  const cs = json(await c.getConsensusStatus());
  return cs.lastFinalizedBlock?.value ?? cs.lastFinalizedBlock;
}
export async function mainnetAgent(c, token = MAINNET_BOOK.agent_token) {
  const param = Buffer.alloc(9); param[0] = 8; param.writeBigUInt64LE(BigInt(token), 1);
  const res = await c.invokeContract({ contract: ContractAddress.create(10082n, 0n), method: ReceiveName.fromString('CIS-8004.agentOf'), parameter: Parameter.fromBuffer(param) });
  const a = parseAgentOf(Buffer.from(res.returnValue?.buffer ?? res.returnValue ?? []));
  return a ? { token_id: token, registry: '<10082,0>', ...a } : null;
}

let cache = null;
export async function mainnetBook({ grpc = mainnetGrpc, now = () => Date.now() } = {}) {
  if (cache && now() - cache.t < 20_000) return cache.body;
  const c = grpc();
  const read = async (fn) => { try { return { ok: true, value: json(await fn()) }; } catch (e) { return { ok: false, error: String(e?.message ?? e).slice(0, 140) }; } };
  const [config, payee, payable, agent, instance] = await Promise.all([
    read(() => getConfigV3(c, BOOK)),
    read(() => getPayeeRecord(c, SELLER, SELLER, BOOK)),
    read(() => getPayableV3(c, SELLER, BigInt(MAINNET_BOOK.payable.payable_id), BOOK)),
    read(() => mainnetAgent(c)),
    read(async () => { const i = json(await c.getInstanceInfo(ContractAddress.create(10115n, 0n))); return { amount_micro_ccd: String(i.amount?.microCcdAmount ?? i.amount ?? '0'), owner: i.owner?.address ?? i.owner ?? null, name: i.name?.value ?? i.name ?? null }; }),
  ]);
  const body = {
    format: 'PVOBOOK-MAINNET', network: 'mainnet', read_at: new Date(now()).toISOString(), book: MAINNET_BOOK,
    live: { config, payee_binding: payee, payable_1: payable, seller_agent: agent, instance },
    holds_funds: instance.ok ? instance.value.amount_micro_ccd !== '0' : null,
    rules: [
      'pay_ccd forwards the invoice amount to the bound payee in the same transaction; the contract balance stays 0',
      'the seller agent is read from the mainnet CIS-8004 registry <10082,0> inside every pay_ccd (owner = seller, Active)',
      'a payable is paid once; a second pay_ccd is refused by the contract',
      'the payer must be a different account from the seller and must acknowledge the payee version first',
    ],
  };
  if (config.ok) cache = { t: now(), body };
  return body;
}

export async function mainnetTx(hash, fetchImpl = fetch, grpc = mainnetGrpc) {
  if (!/^[0-9a-f]{64}$/i.test(String(hash))) return { status: 400, body: { error: 'bad_tx', message: 'A 64-hex transaction hash.' } };
  const r = await fetchImpl(`${WP}/submissionStatus/${hash}`, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) return { status: 502, body: { error: 'wallet_proxy', message: `mainnet wallet-proxy ${r.status}` } };
  const s = await r.json();
  const block = s.blockHashes?.[0] ?? null;
  let height = null, slotTime = null;
  if (block && /^[0-9a-f]{64}$/.test(block)) {
    try { const bi = await grpc().getBlockInfo(BlockHash.fromHexString(block)); height = Number(bi.blockHeight); slotTime = bi.blockSlotTime?.toISOString?.() ?? null; } catch { /* height is best effort */ }
  }
  return { status: 200, body: { network: 'mainnet', hash, status: s.status, outcome: s.outcome ?? null, reject: s.rejectReason ? { message: s.rejectReason } : null, block, block_height: height, block_time: slotTime, links: txLinks('mainnet', hash) } };
}

/** The co-signer gate for a mainnet pay_ccd, read-only: nothing is signed or sent here. */
export async function mainnetPayCheck({ payer }, { grpc = mainnetGrpc, now = () => Date.now() } = {}) {
  if (!ADDR.test(String(payer ?? ''))) return { status: 400, body: { error: 'bad_address', message: 'payer must be a Concordium mainnet account address.' } };
  const c = grpc();
  const checks = [];
  const add = (id, ok, label, detail = null) => checks.push({ id, ok, label, ...(detail ? { detail } : {}) });
  const block = await finalizedBlock(c).catch(() => null);
  const [agent, rec, pay] = await Promise.all([mainnetAgent(c).catch(() => null), getPayeeRecord(c, SELLER, SELLER, BOOK).catch(() => null), getPayableV3(c, SELLER, BigInt(MAINNET_BOOK.payable.payable_id), BOOK).catch(() => null)]);
  add('payer_not_seller', canon(payer) !== canon(SELLER), 'The payer is a different account from the seller');
  add('seller_agent_active', agent?.status === 'Active', 'Seller agent #5729 is Active on the mainnet CIS-8004 registry <10082,0>', agent ? `status ${agent.status}` : 'not read');
  add('seller_agent_owner', !!agent && canon(agent.owner) === canon(SELLER), 'Agent #5729 is owned by the seller account', agent?.owner ?? null);
  add('payee_bound', rec?.status === 'Bound' && rec?.mature_at_ms != null && Number(rec.mature_at_ms) <= now(), 'The payee is bound on the mainnet book and its cooling-off is over', rec ? `${rec.status} v${rec.version}` : 'no record');
  add('payable_open', pay?.status?.tag === 'Unpaid', `Payable #${MAINNET_BOOK.payable.payable_id} is open`, pay?.status?.tag ?? 'not read');
  let dry = null;
  try {
    const res = await c.invokeContract({
      invoker: AccountAddress.fromBase58(payer), contract: ContractAddress.create(10115n, 0n), method: ReceiveName.fromString(`${BOOK.name}.pay_ccd`),
      amount: CcdAmount.fromMicroCcd(10000n), parameter: Parameter.fromBuffer(serPayableKey({ seller: SELLER, payable_id: BigInt(MAINNET_BOOK.payable.payable_id) })), energy: Energy.create(30000n),
    }, block ? undefined : undefined);
    const code = res?.reason?.rejectReason ?? res?.reason?.contents?.rejectReason ?? null;
    dry = res.tag === 'success' ? { outcome: 'accepted' } : { outcome: 'refused', reject_code: code != null ? Number(code) : null };
  } catch (e) { dry = { outcome: 'unavailable', error: String(e?.message ?? e).slice(0, 120) }; }
  add('dry_run', dry?.outcome === 'accepted', 'pay_ccd simulated against the mainnet book at the last finalized block', dry?.reject_code != null ? `contract refused ${dry.reject_code}` : dry?.outcome);
  const ok = checks.every((x) => x.ok);
  return { status: 200, body: { network: 'mainnet', decision: ok ? 'approve' : 'refuse', signed: false, payer, book: MAINNET_BOOK.contract, registry: '<10082,0>', finalized_block: block, checks, dry_run: dry, note: ok ? 'All checks pass.' : 'The co-signer refuses: nothing is signed and nothing is sent.' } };
}

// Small in-memory caches: a finalized tx never changes; a pay check is re-read at most every 15 s per payer.
const txCache = new Map();
const payCache = new Map();
const capped = (m, max) => { while (m.size > max) m.delete(m.keys().next().value); };
async function cachedTx(hash) {
  const k = hash.toLowerCase();
  const hit = txCache.get(k); if (hit) return hit;
  const r = await mainnetTx(k);
  if (r.status === 200 && r.body.status === 'finalized' && r.body.block_height != null) { txCache.set(k, r); capped(txCache, 500); }
  return r;
}
async function cachedPayCheck(payer) {
  const k = String(payer ?? '');
  const hit = payCache.get(k); if (hit && Date.now() - hit.at < 15_000) return hit.r;
  const r = await mainnetPayCheck({ payer: k });
  if (r.status === 200) { payCache.set(k, { at: Date.now(), r }); capped(payCache, 200); }
  return r;
}

// ---- wallet transactions for a mainnet payment (the payer's own wallet signs and pays the fee) ----
let schemas = null;
export function entrySchemas() {
  if (schemas) return schemas;
  const v = readFileSync(new URL('../../contracts/payable_registry_v3/verifiable/payable_registry_v3.wasm.v1', import.meta.url));
  return getEmbeddedModuleSchema({ version: 1, source: new Uint8Array(v.subarray(8)) }).then((raw) => {
    const ms = Buffer.from(raw.buffer ?? raw);
    const of = (e) => getUpdateContractParameterSchema(ms, ContractName.fromString('payable_registry_v3'), EntrypointName.fromString(e));
    schemas = { ack: of('acknowledge_payee'), pay: of('pay_ccd') };
    return schemas;
  });
}
const plain = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? Number(v) : v && typeof v === 'object' && typeof v.address === 'string' && Object.keys(v).length <= 2 ? v.address : v)));
/** JSON form of a binary parameter under its entrypoint schema; re-serialized to the same bytes or refused. */
export function walletJson(buf, schema) {
  const json = plain(deserializeTypeValue(buf, schema));
  const back = Buffer.from(serializeTypeValue(json, schema).buffer ?? serializeTypeValue(json, schema));
  if (!back.equals(Buffer.from(buf))) throw new Error('parameter JSON does not round-trip');
  return json;
}

/**
 * Wallet energy limits (NRG) for the two mainnet wallet transactions. The wallet reserves
 * (limit + ~327 NRG transaction overhead) x the energy price; on mainnet 1 NRG ~= 0.01017 CCD.
 * Measured: acknowledge_payee dry run on the mainnet book used 1133 NRG (testnet finalized
 * acknowledge_payee 0730bbb4: 1454 NRG total); finalized testnet pay_ccd 9f9ef339 / 36ffb5fb used
 * 2785 / 2776 NRG total. Limits are ~1.4x (ack) and ~1.2x (pay) of the measured totals, so the
 * mainnet fee estimate is ~19.6 CCD for acknowledge_payee and ~35.9 CCD for pay_ccd.
 */
export const MAINNET_WALLET_ENERGY = Object.freeze({ acknowledge_payee: 1600, pay_ccd: 3200 });

/**
 * GET /api/mainnet/pay/tx?payer=&name=&payable_id=2: check_payee on the mainnet book for that payer, then the two
 * wallet transactions (acknowledge_payee when the verdict is Match / Close match, and pay_ccd). Nothing is signed or
 * sent here: the payer's wallet signs, pays the fee and sends.
 */
export async function mainnetPayTx({ payer, name, payable_id }, { grpc = mainnetGrpc } = {}) {
  if (!ADDR.test(String(payer ?? ''))) return { status: 400, body: { error: 'bad_address', message: 'payer must be a Concordium mainnet account address.' } };
  const nm = String(name ?? '').trim();
  if (!nm || nm.length > 200) return { status: 400, body: { error: 'bad_name', message: 'name (the payee name on the invoice) is required.' } };
  const id = Number(payable_id ?? 2);
  if (!Number.isSafeInteger(id) || id < 1 || id > 1_000_000) return { status: 400, body: { error: 'bad_payable', message: 'payable_id must be a positive integer.' } };
  if (canon(payer) === canon(SELLER)) return { status: 400, body: { error: 'self_payment', message: 'The payer must be a different account from the seller.' } };
  const sc = await entrySchemas();
  const check = await mainnetVop.check({ payee: SELLER, seller: SELLER, name: nm, buyer: payer });
  const pay = await getPayableV3(grpc(), SELLER, BigInt(id), BOOK).catch(() => null);
  const contract = { index: 10115, subindex: 0 };
  const ackDone = !!check.buyer_ack?.current;
  const ack = check.acknowledge && !ackDone ? {
    contract, receive_name: 'payable_registry_v3.acknowledge_payee', amount_micro: '0',
    parameter_json: walletJson(Buffer.from(check.acknowledge.parameter, 'hex'), sc.ack), schema: { type: 'parameter', value: Buffer.from(sc.ack).toString('base64') }, max_energy: MAINNET_WALLET_ENERGY.acknowledge_payee,
  } : null;
  const payParam = serPayableKey({ seller: SELLER, payable_id: BigInt(id) });
  const payTx = pay ? {
    contract, receive_name: 'payable_registry_v3.pay_ccd', amount_micro: String(pay.amount ?? MAINNET_BOOK.payable.amount_micro_ccd),
    parameter_json: walletJson(payParam, sc.pay), schema: { type: 'parameter', value: Buffer.from(sc.pay).toString('base64') }, max_energy: MAINNET_WALLET_ENERGY.pay_ccd,
  } : null;
  return { status: 200, body: {
    network: 'mainnet', book: MAINNET_BOOK.contract, payer, payable_id: id,
    check: { verdict: check.verdict, payable: check.payable, verified_name: check.verified_name, evidence_hash: check.evidence_hash, reasons: check.reasons, book_version: check.subject?.book?.version ?? null },
    acknowledged: ackDone, acknowledge: ack, pay: payTx, payable: pay ? plain(pay) : null,
    note: 'Sign each transaction in your wallet on Concordium mainnet. The contract refuses pay_ccd without your acknowledgment of a Match (-30) and refuses a second payment of the same invoice.',
  } };
}

export function mainnetBookRoutes({ sendJson, readBody, hitWindow = null, clientIp = null, rateLimited = null }) {
  // Per-IP limit on the routes that fan out to mainnet reads (30 a minute); open when the host passes no limiter (tests).
  const limited = async (req, res) => {
    if (!hitWindow || !clientIp || !rateLimited) return false;
    const w = await hitWindow(`mn:${clientIp(req)}`, 60_000, 30).catch(() => ({ allowed: true }));
    if (w.allowed) return false;
    rateLimited(res, Math.ceil((w.resetMs ?? 30_000) / 1000));
    return true;
  };
  const safe = (fn) => async (req, res, m) => {
    try { return await fn(req, res, m); } catch { return sendJson(res, 502, { error: 'mainnet_unavailable', message: 'The mainnet read did not answer just now. Try again.' }); }
  };
  return [
    ['POST', /^\/api\/mainnet\/vop\/proof$/, safe(async (req, res) => {
      if (await limited(req, res)) return;
      const body = await readBody(req, 64 * 1024).catch(() => null);
      try { return sendJson(res, 200, await mainnetVop.submitProof({ ...(body ?? {}), version: 'v1' })); }
      catch (e) { if (e instanceof VopError) return sendJson(res, e.status, { error: e.code, message: e.message }); throw e; }
    })],
    ['GET', /^\/api\/mainnet\/pay\/tx$/, safe(async (req, res) => { if (await limited(req, res)) return; const u = new URL(req.url, 'http://x'); try { const r = await mainnetPayTx({ payer: u.searchParams.get('payer'), name: u.searchParams.get('name'), payable_id: u.searchParams.get('payable_id') }); return sendJson(res, r.status, r.body); } catch (e) { if (e instanceof VopError) return sendJson(res, e.status, { error: e.code, message: e.message }); throw e; } })],
    ['GET', /^\/api\/mainnet\/book$/, safe(async (req, res) => sendJson(res, 200, await mainnetBook()))],
    ['GET', /^\/api\/mainnet\/tx\/([0-9a-fA-F]{64})$/, safe(async (req, res, m) => { if (await limited(req, res)) return; const r = await cachedTx(m[1]); return sendJson(res, r.status, r.body); })],
    ['POST', /^\/api\/mainnet\/pay\/check$/, safe(async (req, res) => { if (await limited(req, res)) return; const b = await readBody(req, 4 * 1024).catch(() => ({})); const r = await cachedPayCheck(b?.payer); return sendJson(res, r.status, r.body); })],
    ['GET', /^\/api\/mainnet\/pay\/check$/, safe(async (req, res) => { if (await limited(req, res)) return; const u = new URL(req.url, 'http://x'); const r = await cachedPayCheck(u.searchParams.get('payer')); return sendJson(res, r.status, r.body); })],
  ];
}
