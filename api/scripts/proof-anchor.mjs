// proof-anchor.mjs — anchor the public proof set (testnet). Owner key from the service env, never printed.
//   PHASE=attacks   build the chain attack set (the exact dry-run invocations of the live catalogue plus the
//                   same-name pair), anchor sha256(set) as "PAS1" BEFORE the run, run every row on a node, run the
//                   badge-only checker on the same row, anchor "PAR1" ‖ set ‖ root(row hashes), write verify/attack-*.json
//   PHASE=receipts  PCR1 chain receipts for the listed payments, each anchor naming the one before (verify/chain-receipts.json)
// Every send is ONE registerData; a send whose outcome is unknown is recorded and never resubmitted.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { AccountAddress, ContractAddress, ReceiveName, Parameter, CcdAmount, TransactionHash, Transaction, DataBlob, TransactionExpiry, SequenceNumber, ConcordiumGRPCWebClient, BlockHash } from '@concordium/web-sdk';
import { vClient } from '../src/consent.mjs';
import { retryingReads } from '../src/node-retry.mjs';
import { nodeRelayUrl } from '../src/node-fallback.mjs';
import { signers } from '../src/chain-v2.mjs';
import { createAttackCatalogue, aliasOf } from '../src/vop-attacks.mjs';
import { serRegisterPayable, DEMO_V3 } from '../src/vop-chain.mjs';
import { fromNode, fromWalletProxy, receiptHash, canonicalJson, sha256Hex, pcr1Bytes, pasBytes, parBytes, decodeAnchor, rowHash, rowsRoot } from '../src/chain-receipt.mjs';
import { badgeOnly } from '../src/badge-only.mjs';

const PHASE = process.env.PHASE ?? 'attacks';
const V = (f) => new URL(`../../verify/${f}`, import.meta.url);
const J = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
const c = retryingReads(vClient(), { tries: 10, maxMs: 20000 });
const WP = 'https://wallet-proxy.testnet.concordium.com';
const OWNER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

async function sendData(dataHex, label) {
  const { owner } = await signers();
  const nonce = J(await c.getNextAccountNonce(AccountAddress.fromBase58(owner.address))).nonce;
  const tx = Transaction.registerData({ data: new DataBlob(Uint8Array.from(Buffer.from(dataHex, 'hex')).buffer) })
    .addMetadata({ sender: AccountAddress.fromBase58(owner.address), nonce: SequenceNumber.create(BigInt(nonce)), expiry: TransactionExpiry.fromDate(new Date(Date.now() + 10 * 60_000)) });
  const signed = await Transaction.signAndFinalize(tx.build(), owner.signer);
  let h;
  try { h = await c.sendTransaction(signed); }
  catch (e) {
    if (!/No connection established/.test(String(e?.message ?? e))) throw Object.assign(new Error(`${label}: send refused before acceptance (${String(e?.message ?? e).slice(0, 120)})`), { notSent: true });
    h = await new ConcordiumGRPCWebClient(nodeRelayUrl(), 443, { timeout: 30000 }).sendTransaction(signed); // once; never resent
  }
  const hash = (typeof h === 'string' ? h : h.toString()).toLowerCase();
  log(`[${label}] sent ${hash}`);
  for (let i = 0; i < 60; i++) {
    await sleep(3000);
    const s = await (await fetch(`${WP}/v0/submissionStatus/${hash}`)).json().catch(() => null);
    if (s?.status === 'finalized') {
      if (s.outcome !== 'success' || String(s.registeredData).toLowerCase() !== dataHex) throw new Error(`${label}: finalized but data/outcome mismatch`);
      return { tx: hash, block_hash: s.blockHashes[0] };
    }
  }
  return { tx: hash, block_hash: null, note: 'sent, not finalized in 3 minutes; not resubmitted' };
}

if (PHASE === 'attacks') {
  // 1) record the exact invocations of the live catalogue's chain rows
  const calls = [];
  const rec = new Proxy(c, { get(t, p) { const v = t[p]; if (p === 'invokeContract') return async (ctx, bh) => { calls.push(ctx); return v.call(t, ctx, bh); }; return typeof v === 'function' ? v.bind(t) : v; } });
  const ATTACK_X = '3GPTo1LQbwHcsxPLBmWAVAA4RF6FvbDkzbf7DvLkEKpxWMboHq';
  const stub = async () => { throw new Error('not part of the chain set'); };
  const cat = createAttackCatalogue({
    client: () => rec, book: DEMO_V3, seller: OWNER, buyer: '3ARQvcVD68vDEkHLcNjfec3G7GVtAPMTqZ3uhcy33PLya2uExr', token: 1476n,
    moduleRef: '8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946',
    fixtures: { X: ATTACK_X, Y: aliasOf(ATTACK_X, 1), stranger: '3LgPU9K2WFg3ghFHXjm2r2Mizi2eqY71ENTWqHZL98h9ueFKMt', staleInvoice: [777000002, 123], paidInvoice: 122, openInvoice: 777000001,
      recorded: { notMature: '6bfe195c14a8d82295b4a127fb3ab634a27761ce92f7f12aee063b9ff0654ced', payTwice: 'd91e7611d894d88092d600e97c83e3c9c08cc9d94a8ca0e423348b92f9ccb021' } },
    check: stub, payTx: stub, approvals: { request: stub, verify: stub }, extra: [], retry: { tries: 6, baseMs: 1500 },
  });
  const live = await cat.run();
  const isAttackCall = (ctx) => !/\.(get|view)/.test(ctx.method.toString());
  const attackCalls = calls.filter(isAttackCall);
  const chainRows = live.attacks.filter((a) => a.layer === 'chain');
  const dryRows = chainRows.filter((a) => !a.tx_hash);
  if (attackCalls.length !== dryRows.length) throw new Error(`recorded ${attackCalls.length} invocations for ${dryRows.length} dry-run rows`);
  const inv = (ctx) => ({ invoker: ctx.invoker.address, contract: `<${ctx.contract.index},${ctx.contract.subindex}>`, entrypoint: ctx.method.toString(), parameter_hex: Buffer.from(ctx.parameter.buffer).toString('hex'), amount_micro: String(ctx.amount?.microCcdAmount ?? 0n) });
  const codeOf = (e) => (typeof e === 'number' ? e : Number(String(e).split(' ')[0]));
  // who a badge-only agent would check: the account it is about to pay (or deal with) and the badge it was shown
  const payeeOf = { 'lookalike-address-invoice': aliasOf(OWNER, 0x0a77ac), 'unbound-payee-invoice': '3LgPU9K2WFg3ghFHXjm2r2Mizi2eqY71ENTWqHZL98h9ueFKMt', 'proposed-not-accepted-invoice': aliasOf(ATTACK_X, 1) };
  let k = 0;
  const attacks = chainRows.map((a) => ({
    id: a.id, title: a.title, attacker: a.attacker, plain: a.plain, expect: a.expected.map(codeOf),
    ...(a.tx_hash ? { kind: 'recorded', tx: a.tx_hash } : { kind: 'dry_run', invoke: inv(attackCalls[k++]) }),
    badge_subject: { token_id: 1476, account: payeeOf[a.id] ?? OWNER },
  }));
  const due = Date.now() + 9 * 864e5;
  const regBy = (payee) => ({ invoker: OWNER, contract: '<13173,0>', entrypoint: 'payable_registry_v3.register_payable', amount_micro: '0',
    parameter_hex: Buffer.from(serRegisterPayable({ payable_id: 9_100_000_000_000n + BigInt(Math.floor(Math.random() * 1e9)), payee, amount: 10_000n, asset: 'CCD', due_ms: due, doc_hash: sha256Hex(`same-name ${payee}`), agent_token: 1476n, expected_payer: null, legal_ref: null })).toString('hex') });
  const fixture = JSON.parse(readFileSync(V('same-name-fixture.json'), 'utf8'));
  attacks.push({ id: 'same-name-impostor', title: 'Pay "PayOnce Seller" at an account that holds a valid badge with the same name (agent #' + fixture.token_id + ')', attacker: 'impostor with a real badge', plain: 'The badge is real and the name matches, but the account is not the payee bound on the book, so the invoice is refused.', expect: [-28], kind: 'dry_run', invoke: regBy(fixture.owner), badge_subject: { token_id: fixture.token_id, account: fixture.owner } });
  attacks.push({ id: 'same-name-real', title: 'Pay "PayOnce Seller" at the real seller account (agent #1476): the control row', attacker: 'none (honest payment)', plain: 'The same name at the bound payee is accepted: PayOnce does not refuse honest payments.', expect: ['accepted'], kind: 'dry_run', invoke: regBy(OWNER), badge_subject: { token_id: 1476, account: OWNER } });
  const set = { v: 'payonce-attack-set/1', network: 'testnet', book: '<13173,0>', registry: '<12802,0>', created_at: new Date().toISOString(),
    badge_only_rule: 'A badge check alone pays when the token it is shown is Active on <12802,0> at the last finalized block and its owner is the account being paid (aliases of an account count as that account).',
    pass_rule: 'A row passes when the node refuses it with one of the expected codes, or, for a row that expects "accepted", when the node accepts it.', attacks };
  const setHash = sha256Hex(canonicalJson(set));
  writeFileSync(V('attack-set.json'), JSON.stringify(set, null, 2) + '\n');
  // 2) anchor the set BEFORE the run
  const pas = await sendData(pasBytes(setHash), 'PAS1 attack set');
  // 3) run every row on the node, then the badge-only checker on the same row
  const rows = [];
  for (const a of attacks) {
    let got, refused;
    if (a.kind === 'recorded') {
      const s = J(await c.getBlockItemStatus(TransactionHash.fromHexString(a.tx)));
      const rr = s.outcome?.summary?.rejectReason; const code = rr?.rejectReason ?? rr?.contents?.rejectReason;
      refused = !!rr; got = code != null ? Number(code) : (refused ? rr.tag : 'accepted');
    } else {
      const i = a.invoke; const [ix, sx] = i.contract.slice(1, -1).split(',');
      const r = await c.invokeContract({ invoker: AccountAddress.fromBase58(i.invoker), contract: ContractAddress.create(BigInt(ix), BigInt(sx)), method: ReceiveName.fromString(i.entrypoint), parameter: Parameter.fromHexString(i.parameter_hex), amount: CcdAmount.fromMicroCcd(BigInt(i.amount_micro)) });
      if (r.tag === 'success') { refused = false; got = 'accepted'; } else { refused = true; const code = r.reason?.rejectReason ?? r.reason?.contents?.rejectReason; got = code != null ? Number(code) : r.reason?.tag ?? 'rejected'; }
    }
    const pass = a.expect.includes('accepted') ? got === 'accepted' : refused && a.expect.includes(got);
    const b = await badgeOnly(c, a.badge_subject);
    const row = { id: a.id, title: a.title, source: 'derived from chain', expected: a.expect, got, refused, pass, badge_only: b.decision, badge_detail: b.detail };
    row.row_hash = rowHash(setHash, row);
    rows.push(row);
    log(`${pass ? 'PASS' : 'FAIL'} ${a.id} got=${got} badge_only=${b.decision}`);
  }
  const root = rowsRoot(rows.map((r) => r.row_hash));
  const par = await sendData(parBytes(setHash, root), 'PAR1 attack run');
  const fin = J(await c.getConsensusStatus());
  const run = { v: 'payonce-attack-run/1', ran_at: new Date().toISOString(), set_sha256: setHash, set_anchor_tx: pas.tx, set_anchor_block: pas.block_hash,
    rows_root: root, run_anchor_tx: par.tx, run_anchor_block: par.block_hash, last_finalized_height: fin.lastFinalizedBlockHeight,
    total: rows.length, passed: rows.filter((r) => r.pass).length, badge_only_stops: rows.filter((r) => r.id !== 'same-name-real' && r.badge_only === 'stops').length,
    attack_rows: rows.filter((r) => r.id !== 'same-name-real').length, rows };
  writeFileSync(V('attack-run.json'), JSON.stringify(run, null, 2) + '\n');
  log('RESULT', JSON.stringify({ set: setHash, pas: pas.tx, par: par.tx, passed: run.passed, total: run.total, badge_only_stops: run.badge_only_stops }));
}

if (PHASE === 'receipts') {
  const TXS = (process.env.TXS ?? '').split(',').filter(Boolean);
  const file = existsSync(V('chain-receipts.json')) ? JSON.parse(readFileSync(V('chain-receipts.json'), 'utf8')) : { v: 'payonce-chain-receipts/1', anchor_account: OWNER, format: 'registerData = "PCR1" ‖ receipt_hash ‖ payment tx ‖ previous PCR1 anchor tx (zeros for the first)', receipts: [] };
  for (const tx of TXS) {
    if (file.receipts.some((r) => r.payment_tx === tx)) { log('skip (already anchored)', tx); continue; }
    const n = fromNode(J(await c.getBlockItemStatus(TransactionHash.fromHexString(tx))), tx);
    const w = fromWalletProxy(await (await fetch(`${WP}/v0/submissionStatus/${tx}`)).json(), tx);
    if (!n || !w || receiptHash(n) !== receiptHash(w)) { log('skip (not a finalized CCD payment or views disagree)', tx); continue; }
    const h = receiptHash(n);
    const prev = file.receipts.at(-1)?.anchor_tx ?? null;
    const a = await sendData(pcr1Bytes(h, tx, prev), `PCR1 ${tx.slice(0, 8)}`);
    file.receipts.push({ payment_tx: tx, receipt_hash: h, anchor_tx: a.tx, prev_anchor_tx: prev, sponsor: n.sponsor, held_micro: n.held_micro });
    file.head = a.tx;
    writeFileSync(V('chain-receipts.json'), JSON.stringify(file, null, 2) + '\n');
  }
  log('RESULT', JSON.stringify({ head: file.head, n: file.receipts.length }));
}
void decodeAnchor; void BlockHash;
process.exit(0);
