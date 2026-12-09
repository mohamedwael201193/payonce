// PayOnce v3 payee book on Concordium MAINNET <10115,0>: the same verifiable module as the testnet books
// (8641046e…), initialised against the official mainnet CIS-8004 registry <10082,0>. Non-custodial: pay_ccd forwards
// the amount to the bound payee in the same transaction; the contract balance stays 0.
//   GET /api/mainnet/book                 live reads: config, payee binding, payable #1, registry agent #5729, contract balance
//   GET /api/mainnet/tx/:hash             mainnet transaction status (wallet-proxy), for the site's wallet flow
//   POST /api/mainnet/pay/check {payer}   the co-signer gate, read-only: mainnet registry + book reads and a pay_ccd dry run
import { AccountAddress, CcdAmount, ContractAddress, Energy, Parameter, ReceiveName } from '@concordium/web-sdk';
import { mainnetGrpc } from './vop-mainnet.mjs';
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
  payable: { payable_id: 1, amount_micro_ccd: '10000', asset: 'CCD', doc: '/proofs/mainnet/invoice_1.txt', doc_sha256: 'f65d8dedb3b9b37b0347446bb095075caf6e1505b0457a09ea9c904dca15c048', due: '2026-12-16T17:50:00Z' },
  payee_record: { url: '/proofs/mainnet/payee_record_3zs9.json', sha256: 'b617e0a8418e60ea332522d88e0146802ec320d8c3789acee9351d1976050d0a', legal_name: 'PayOnce', identity_kind: 2, idp_index: 2 },
  txs: Object.freeze([
    { step: 'deploy_module', tx: 'a450ab3a27769ece52fa81a3fd4f4fd2dcdbef7024a53f73b81912cbd5172751', block: 'ccce2e1b5065082f9183fb6f281c07d6d4a05355f17faf5cd3915806786f04b3', cost_micro_ccd: '1128161378' },
    { step: 'init_contract', tx: '843b40ae2aa3432d3bf63cbdc7ca8676b4cd75890dfaaeb3dd42bf5352686ade', block: '923cf6066ad480d2d4955fde3d7ad61e1ee7eeaeb5fc05b46406b6a069589adb', cost_micro_ccd: '11365084' },
    { step: 'propose_payee (self payee, bound by the seller signature)', tx: 'c98aeebfc93314b7507399a0f93788096299b003f9af43271535a7495f3c7d9d', block: 'b7a4029a8ee7e8a596342464e85d57afb5b8058be1814a24f30314caaf897c04', cost_micro_ccd: '23118633' },
    { step: 'register_payable #1 (0.01 CCD)', tx: '291fb5472e6a7aaabd10c2fb21b5932a93d6b7c63b47c287175be03448cf1b6a', block: '684da6da40438117f3c3cc3c5b60ccca73db5dafcae555c63957345a2e07fd33', cost_micro_ccd: '20827687' },
  ].map((t) => Object.freeze({ ...t, links: txLinks('mainnet', t.tx) }))),
  instance_url: 'https://ccdexplorer.io/mainnet/instance/10115/0',
});
const BOOK = bookAt(10115, 0);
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
    read(() => getPayableV3(c, SELLER, 1n, BOOK)),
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

export async function mainnetTx(hash, fetchImpl = fetch) {
  if (!/^[0-9a-f]{64}$/i.test(String(hash))) return { status: 400, body: { error: 'bad_tx', message: 'A 64-hex transaction hash.' } };
  const r = await fetchImpl(`${WP}/submissionStatus/${hash}`, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) return { status: 502, body: { error: 'wallet_proxy', message: `mainnet wallet-proxy ${r.status}` } };
  const s = await r.json();
  return { status: 200, body: { network: 'mainnet', hash, status: s.status, outcome: s.outcome ?? null, reject: s.rejectReason ? { message: s.rejectReason } : null, block: s.blockHashes?.[0] ?? null, links: txLinks('mainnet', hash) } };
}

/** The co-signer gate for a mainnet pay_ccd, read-only: nothing is signed or sent here. */
export async function mainnetPayCheck({ payer }, { grpc = mainnetGrpc, now = () => Date.now() } = {}) {
  if (!ADDR.test(String(payer ?? ''))) return { status: 400, body: { error: 'bad_address', message: 'payer must be a Concordium mainnet account address.' } };
  const c = grpc();
  const checks = [];
  const add = (id, ok, label, detail = null) => checks.push({ id, ok, label, ...(detail ? { detail } : {}) });
  const block = await finalizedBlock(c).catch(() => null);
  const [agent, rec, pay] = await Promise.all([mainnetAgent(c).catch(() => null), getPayeeRecord(c, SELLER, SELLER, BOOK).catch(() => null), getPayableV3(c, SELLER, 1n, BOOK).catch(() => null)]);
  add('payer_not_seller', canon(payer) !== canon(SELLER), 'The payer is a different account from the seller');
  add('seller_agent_active', agent?.status === 'Active', 'Seller agent #5729 is Active on the mainnet CIS-8004 registry <10082,0>', agent ? `status ${agent.status}` : 'not read');
  add('seller_agent_owner', !!agent && canon(agent.owner) === canon(SELLER), 'Agent #5729 is owned by the seller account', agent?.owner ?? null);
  add('payee_bound', rec?.status === 'Bound' && rec?.mature_at_ms != null && Number(rec.mature_at_ms) <= now(), 'The payee is bound on the mainnet book and its cooling-off is over', rec ? `${rec.status} v${rec.version}` : 'no record');
  add('payable_open', pay?.status?.tag === 'Unpaid', 'Payable #1 is open (not paid yet)', pay?.status?.tag ?? 'not read');
  let dry = null;
  try {
    const res = await c.invokeContract({
      invoker: AccountAddress.fromBase58(payer), contract: ContractAddress.create(10115n, 0n), method: ReceiveName.fromString(`${BOOK.name}.pay_ccd`),
      amount: CcdAmount.fromMicroCcd(10000n), parameter: Parameter.fromBuffer(serPayableKey({ seller: SELLER, payable_id: 1n })), energy: Energy.create(30000n),
    }, block ? undefined : undefined);
    const code = res?.reason?.rejectReason ?? res?.reason?.contents?.rejectReason ?? null;
    dry = res.tag === 'success' ? { outcome: 'accepted' } : { outcome: 'refused', reject_code: code != null ? Number(code) : null };
  } catch (e) { dry = { outcome: 'unavailable', error: String(e?.message ?? e).slice(0, 120) }; }
  add('dry_run', dry?.outcome === 'accepted', 'pay_ccd simulated against the mainnet book at the last finalized block', dry?.reject_code != null ? `contract refused ${dry.reject_code}` : dry?.outcome);
  const ok = checks.every((x) => x.ok);
  return { status: 200, body: { network: 'mainnet', decision: ok ? 'approve' : 'refuse', signed: false, payer, book: MAINNET_BOOK.contract, registry: '<10082,0>', finalized_block: block, checks, dry_run: dry, note: ok ? 'All checks pass.' : 'The co-signer refuses: nothing is signed and nothing is sent.' } };
}

export function mainnetBookRoutes({ sendJson, readBody }) {
  return [
    ['GET', /^\/api\/mainnet\/book$/, async (req, res) => sendJson(res, 200, await mainnetBook())],
    ['GET', /^\/api\/mainnet\/tx\/([0-9a-fA-F]{64})$/, async (req, res, m) => { const r = await mainnetTx(m[1]); return sendJson(res, r.status, r.body); }],
    ['POST', /^\/api\/mainnet\/pay\/check$/, async (req, res) => { const b = await readBody(req).catch(() => ({})); const r = await mainnetPayCheck(b ?? {}); return sendJson(res, r.status, r.body); }],
    ['GET', /^\/api\/mainnet\/pay\/check$/, async (req, res) => { const u = new URL(req.url, 'http://x'); const r = await mainnetPayCheck({ payer: u.searchParams.get('payer') }); return sendJson(res, r.status, r.body); }],
  ];
}
