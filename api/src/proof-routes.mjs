// Proof anyone can re-run (testnet).
//   GET  /api/proof/scoreboard           the anchored attack run: per row the node's answer, what a badge check alone did,
//                                        the row hash, and the PAS1 (set, before the run) / PAR1 (run) anchor transactions
//   GET  /api/proof/chain-receipts       PCR1 chain receipts (payment -> receipt hash -> anchor, each anchor names the one before)
//   GET  /api/proof/chain-receipts/:tx   one of them
//   POST /api/proof/live-run             PayOnce's own buyer agent makes one real sponsored testnet payment (x402, 0.01 CCD to devmo),
//                                        then its PCR1 receipt is anchored; the browser re-derives it from chain (/verify/<tx>)
//   GET  /api/proof/live-run/last        the last recorded live run (shown when the button is throttled)
// Everything here is also derivable without this API: `npx payonce-pq-verify attacks|demo|reconcile` and /verify/<tx>.
import { readFileSync, existsSync } from 'node:fs';
import { TransactionHash, BlockHash, AccountAddress } from '@concordium/web-sdk';
import { fromNode, receiptHash, pcr1Bytes } from './chain-receipt.mjs';
import { kvGet, kvPut } from './store.mjs';
import { vClient } from './consent.mjs';
import { retryingReads } from './node-retry.mjs';

const ROOT = new URL('../../verify/', import.meta.url);
const readJson = (f) => { const u = new URL(f, ROOT); return existsSync(u) ? JSON.parse(readFileSync(u, 'utf8')) : null; };
const EXPLORER = (tx) => `https://ccdexplorer.io/testnet/transaction/${tx}`;
const APP = process.env.PAYONCE_APP_URL ?? 'https://payonce-tau.vercel.app';
const J = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
const NS = 'proof_kit';
const HEX = /^[0-9a-f]{64}$/;
const SPONSOR = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const SPONSOR_FLOOR_MICRO = 50_000_000n; // the live run stops if the sponsor would drop under 50 CCD
export const LIVE_RUN_LIMITS = { perIpWindowMs: 180_000, perIp: 1, perDay: 30 };

export const BADGE_BOUNDARY = {
  does: [
    'Says an agent is on the Concordium Agent Registry, Active, and owned by a given account.',
    'Links that account to an identity a Concordium identity provider issued.',
  ],
  does_not: [
    'Say the account on this invoice is the payee you meant to pay (the payee check does).',
    'Stop a second badged agent that copies the same name.',
    'Stop paying twice, the wrong amount, or an invoice whose payee was changed.',
    'Give spending authority: that comes from the signed mandate, not from the badge.',
  ],
};

let client = null;
const node = () => (client ??= retryingReads(vClient(), { tries: 8, maxMs: 15000 }));

export function scoreboard() {
  const run = readJson('attack-run.json');
  const set = readJson('attack-set.json');
  if (!run || !set) return null;
  const attacks = run.rows.filter((r) => r.id !== 'same-name-real');
  const refused = attacks.filter((r) => r.refused).length;
  const expectedCode = attacks.filter((r) => r.pass).length;
  const stops = attacks.filter((r) => r.badge_only === 'stops').length;
  const byId = Object.fromEntries(set.attacks.map((a) => [a.id, a]));
  return {
    headline: `${refused} of ${attacks.length} attacks refused; a badge check alone stops ${stops}`,
    refused, refused_with_expected_code: expectedCode, attacks: attacks.length, badge_only_stops: stops, control_rows: run.rows.length - attacks.length,
    ran_at: run.ran_at, network: 'Concordium testnet', book: set.book, registry: set.registry,
    set_sha256: run.set_sha256, set_anchor_tx: run.set_anchor_tx, set_anchor_url: EXPLORER(run.set_anchor_tx),
    rows_root: run.rows_root, run_anchor_tx: run.run_anchor_tx, run_anchor_url: EXPLORER(run.run_anchor_tx),
    badge_only_rule: set.badge_only_rule, pass_rule: set.pass_rule,
    anchors: 'registerData "PAS1" ‖ sha256(attack set) before the run; "PAR1" ‖ sha256(attack set) ‖ sha256(row hashes in order) after it',
    rerun: 'npx payonce-pq-verify attacks', rerun_api: '/api/proof/attacks?fresh=1', boundary: BADGE_BOUNDARY,
    rows: run.rows.map((r) => ({ ...r, kind: byId[r.id]?.kind ?? null, recorded_tx: byId[r.id]?.tx ?? null, attacker: byId[r.id]?.attacker ?? null, plain: byId[r.id]?.plain ?? null, control: r.id === 'same-name-real', anchor_tx: run.run_anchor_tx })),
  };
}

async function liveReceipts() { return (await kvGet(NS, 'pcr1_live').catch(() => null))?.receipts ?? []; }
export async function chainReceipts() {
  const f = readJson('chain-receipts.json') ?? { receipts: [] };
  const live = await liveReceipts();
  const all = [...f.receipts.map((r) => ({ ...r, source: 'backfill' })), ...live.map((r) => ({ ...r, source: 'live run' }))];
  return { v: 'payonce-chain-receipts/1', anchor_account: SPONSOR, format: f.format, head: all.at(-1)?.anchor_tx ?? null, count: all.length,
    receipts: all.map((r) => ({ ...r, fee_paid_by: r.fee_paid_by ?? (r.sponsor ? 'sponsor' : 'sender'), verify_url: `${APP}/verify/${r.payment_tx}?a=${r.anchor_tx}`, anchor_url: EXPLORER(r.anchor_tx) })) };
}
export async function chainReceiptFor(tx) {
  const t = String(tx).toLowerCase();
  return (await chainReceipts()).receipts.find((r) => r.payment_tx === t) ?? null;
}

async function paymentFromNode(tx, tries = 30) {
  for (let i = 0; i < tries; i++) {
    const s = J(await node().getBlockItemStatus(TransactionHash.fromHexString(tx)));
    if (s.status === 'finalized') return { status: s, receipt: fromNode(s, tx) };
    await new Promise((r) => setTimeout(r, 2000));
  }
  return { status: null, receipt: null };
}

/** K9: chain facts every receipt carries. Cached per payment tx (they never change once finalized). */
export async function chainEvidence(paymentTx, verifierChecks = []) {
  if (!HEX.test(String(paymentTx ?? ''))) return null;
  let ev = await kvGet(NS, `ev:${paymentTx}`).catch(() => null);
  if (!ev) {
    const { status, receipt } = await paymentFromNode(paymentTx, 1);
    if (!status) return null;
    const sum = status.outcome?.summary ?? {};
    const evs = JSON.stringify(sum.events ?? []);
    const regRead = /CIS-8004\.agentOf/.test(evs);
    const info = J(await node().getBlockInfo(BlockHash.fromHexString(status.outcome.blockHash)));
    const height = Number(info.blockHeight);
    ev = {
      registry_read_block: regRead ? { height, block_hash: status.outcome.blockHash, read: 'CIS-8004.agentOf on <12802,0>, called by the book contract inside the payment transaction' } : { height: null, block_hash: null, read: 'no registry call inside this payment transaction' },
      payment_block_height: height,
      sponsor: sum.sponsor?.sponsor ? { account: sum.sponsor.sponsor, cost_micro: String(sum.sponsor.cost) } : null,
      fee_paid_by: sum.sponsor?.sponsor ? 'sponsor' : 'sender', sender_cost_micro: String(sum.cost ?? '0'),
      chain_receipt_hash: receipt ? receiptHash(receipt) : null, held_by_contract_micro: receipt?.held_micro ?? null,
    };
    await kvPut(NS, `ev:${paymentTx}`, ev).catch(() => {});
  }
  const pcr = await chainReceiptFor(paymentTx);
  const guard = (verifierChecks ?? []).map((c, i) => ({ order: i + 1, id: c.id, label: c.label ?? c.detail ?? c.id, status: c.status ?? (c.ok === true ? 'ok' : c.ok === false ? 'fail' : null) }));
  return { ...ev, guard, guard_source: 'after-pay verifier, re-run against chain state', guard_policy: 'fail-closed: the receipt counts as verified only when every check, in this order, is ok', chain_receipt: { receipt_hash: ev.chain_receipt_hash, anchor_tx: pcr?.anchor_tx ?? null, verify_url: `${APP}/verify/${paymentTx}${pcr ? `?a=${pcr.anchor_tx}` : ''}` } };
}

let chainLock = Promise.resolve();
async function anchorLive(paymentTx, receipt, { send, waitFinalized }) {
  const run = async () => {
    const f = readJson('chain-receipts.json') ?? { receipts: [] };
    const live = await liveReceipts();
    const prev = live.at(-1)?.anchor_tx ?? f.head ?? null;
    const h = receiptHash(receipt);
    const sent = await send(pcr1Bytes(h, paymentTx, prev));
    const entry = { payment_tx: paymentTx, receipt_hash: h, anchor_tx: sent.txHash, prev_anchor_tx: prev, sponsor: receipt.sponsor, held_micro: receipt.held_micro, at: new Date().toISOString() };
    await kvPut(NS, 'pcr1_live', { receipts: [...live, entry] });
    const fin = await waitFinalized(sent.txHash).catch(() => ({ ok: false }));
    return { ...entry, anchor_finalized: !!fin.ok };
  };
  const p = chainLock.then(run, run); chainLock = p.catch(() => {}); return p;
}

export function proofRoutes({ sendJson, apiError, clientIp, hitWindow, x402, sellers, send, waitFinalized }) {
  const live = async (req, res) => {
    const last = await kvGet(NS, 'live_last').catch(() => null);
    // The site proxies /api through edge servers whose address varies, so the per-visitor window is also
    // enforced site-wide: one live run every 3 minutes for everyone (stricter than per IP).
    const w0 = await hitWindow(`liverun:${clientIp(req)}`, LIVE_RUN_LIMITS.perIpWindowMs, LIVE_RUN_LIMITS.perIp);
    const w = w0.allowed ? await hitWindow('liverun:any', LIVE_RUN_LIMITS.perIpWindowMs, 1) : w0;
    if (!w.allowed) return apiError(res, 429, 'rate_limited', 'app', 'One live run every 3 minutes. The last run is shown below.', { retryable: true, retry_after_s: Math.ceil((w.resetMs ?? 180_000) / 1000), last_run: last });
    const d = await hitWindow('liverun:day', 86_400_000, LIVE_RUN_LIMITS.perDay);
    if (!d.allowed) return apiError(res, 429, 'daily_budget_used', 'app', 'Today’s 30 live runs are used up. The last run is shown below.', { retryable: true, last_run: last });
    try {
      const bal = J(await node().getAccountInfo(AccountAddress.fromBase58(SPONSOR)));
      const micro = BigInt(String(bal.accountAmount?.microCcdAmount ?? bal.accountAmount ?? '0'));
      if (micro < SPONSOR_FLOOR_MICRO) return apiError(res, 503, 'sponsor_floor', 'app', 'The sponsor account is under its floor, so no payment was started. Nothing was sent.', { retryable: false, last_run: last });
    } catch { return apiError(res, 503, 'node_busy', 'node', 'The testnet node did not answer, so no payment was started. Nothing was sent.', { retryable: true, last_run: last }); }
    const seller = sellers.find((s) => s.id === 'payonce-agents'); // fixed seller: the button can pay nobody else
    let buy;
    try { buy = await x402.buy({ url: seller.url, method: seller.method, name: seller.name, approved: false, buyer: 'payonce_live_run' }); }
    catch (e) { return apiError(res, e?.status ?? 502, e?.code ?? 'live_run_failed', 'app', `The payment did not run (${String(e?.message ?? e).slice(0, 160)}).`, { retryable: false, last_run: last }); }
    const tx = String(buy?.tx_hash ?? '').toLowerCase();
    if (!buy?.paid || !HEX.test(tx)) return apiError(res, 409, 'not_paid', 'app', `Nothing was paid: ${buy?.decision?.why ?? buy?.note ?? 'the buyer refused'}`, { retryable: false, decision: buy?.decision ?? null, last_run: last });
    const { receipt } = await paymentFromNode(tx);
    let anchor = null; let anchor_error = null;
    if (receipt) {
      try { anchor = await anchorLive(tx, receipt, { send, waitFinalized }); }
      catch (e) { anchor_error = e?.notSent ? 'The receipt anchor was not sent (the node refused it before acceptance); the payment itself is final.' : 'The receipt anchor status is unknown and is not resent; the payment itself is final.'; }
    }
    const out = {
      at: new Date().toISOString(), network: 'Concordium testnet', operated_by: 'PayOnce (all three parties are PayOnce-operated test accounts; not an outside user)',
      parties: { payer: { account: '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs', label: 'PayOnce buyer agent #1488' }, payee: { account: seller.pay_to ?? buy.pay_to, label: 'devmo, Test IDP (Business), testnet' }, sponsor: { account: SPONSOR, label: 'PayOnce sponsor (pays the fee)' } },
      amount_ccd: buy.selected?.amount_ccd ?? '0.01', payment_tx: tx, payment_url: EXPLORER(tx), verdict: buy.check?.verdict ?? null,
      guard: (buy.check?.checks ?? []).map((c, i) => ({ order: i + 1, id: c.id, ok: c.ok, detail: c.detail })), guard_policy: 'fail-closed: any check that is not ok stops the payment',
      mandate: buy.mandate ?? null, receipt_hash: anchor?.receipt_hash ?? (receipt ? receiptHash(receipt) : null), anchor_tx: anchor?.anchor_tx ?? null, anchor_url: anchor ? EXPLORER(anchor.anchor_tx) : null,
      prev_anchor_tx: anchor?.prev_anchor_tx ?? null, anchor_error, sponsor_cost_micro: null, verify_url: `/verify/${tx}${anchor ? `?a=${anchor.anchor_tx}` : ''}`,
    };
    await kvPut(NS, 'live_last', out).catch(() => {});
    return sendJson(res, 200, out);
  };
  const ok = (fn) => async (req, res, m) => { try { const v = await fn(req, res, m); if (v === undefined) return; return v === null ? apiError(res, 404, 'not_found', 'app', 'Not found.') : sendJson(res, 200, v); } catch (e) { return apiError(res, 502, 'proof_unavailable', 'node', String(e?.message ?? e).slice(0, 160), { retryable: true }); } };
  return [
    ['GET', /^\/api\/proof\/scoreboard$/, ok(async () => scoreboard())],
    ['GET', /^\/api\/proof\/chain-receipts$/, ok(async () => chainReceipts())],
    ['GET', /^\/api\/proof\/chain-receipts\/([0-9a-fA-F]{64})$/, ok(async (req, res, m) => chainReceiptFor(m[1]))],
    ['GET', /^\/api\/proof\/live-run\/last$/, ok(async () => (await kvGet(NS, 'live_last').catch(() => null)) ?? { none: true })],
    ['POST', /^\/api\/proof\/live-run$/, live],
  ];
}
