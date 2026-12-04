import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { verifyReceipt, verifyBinding, verifyChallenge, bindAnchorHex, keyAnchorHex, PINS, verifyXBinding, xbindAnchorHex, verifyLedger, repairMessage, repairBytesHex, parsePayment, recordedVerdictHolds, paymentAmountDetail } from '../src/index.mjs';
import { handle, TOOLS } from '../bin/payonce-pq-mcp.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const fx = JSON.parse(readFileSync(new URL('./receipt.fixture.json', import.meta.url)));
const keys = { ml_b64: fx.key.public_key_b64, slh_b64: fx.key.slh.public_key_b64, pin_ml: fx.key.public_key_sha256, pin_slh: fx.key.slh.public_key_sha256 };

test('PVOPQ2 receipt: verifies offline; tamper fails; Q-day keeps only sha256/PQ rows', async () => {
  const ok = await verifyReceipt(fx.receipt, keys);
  assert.equal(ok.ok, true, JSON.stringify(ok.rows.filter((r) => !r.ok)));
  assert.ok(ok.rows.some((r) => r.survives_q_day) && ok.rows.some((r) => !r.survives_q_day));
  const t = structuredClone(fx.receipt); t.record.payment.payee = t.record.payment.payer;
  assert.equal((await verifyReceipt(t, keys)).ok, false);
  assert.equal((await verifyReceipt(fx.receipt, { ...keys, pin_ml: PINS.ml_dsa_65 })).ok, false, 'wrong pin must fail');
});

const kp = ml_dsa65.keygen(randomBytes(32));
const pk_b64 = Buffer.from(kp.publicKey).toString('base64');
const ACC = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
const statement = `PayOnce post-quantum payee key (PVOPB1)\nnetwork: testnet\naccount: ${ACC}\nml-dsa-65 key sha256: ${sha(kp.publicKey)}\nnonce: ab\nissued: 2026-12-03T00:00:00Z`;
const sign = (m, sk = kp.secretKey) => Buffer.from(ml_dsa65.sign(new TextEncoder().encode(m), sk)).toString('base64');
const binding = { v: 'PVOPB1', account: ACC, pk_b64, pk_sha256: sha(kp.publicKey), statement, statement_sha256: sha(statement), pq_signature_b64: sign(statement), anchor: { tx_hash: 'aa'.repeat(32) } };

test('PVOPB1 binding: proof of possession + on-chain anchor', async () => {
  const chain = async () => ({ status: 'finalized', outcome: 'success', registeredData: bindAnchorHex(statement) });
  assert.equal((await verifyBinding(binding, { account: ACC, chain })).ok, true);
  assert.equal((await verifyBinding(binding, { account: ACC, chain: async () => ({ status: 'finalized', outcome: 'success', registeredData: '00' }) })).ok, false);
  const other = ml_dsa65.keygen(randomBytes(32));
  assert.equal((await verifyBinding({ ...binding, pq_signature_b64: sign(statement, other.secretKey) })).ok, false);
  assert.equal((await verifyBinding(binding, { account: '4'.repeat(50) })).ok, false);
  assert.equal(Buffer.from(bindAnchorHex(statement), 'hex').length, 38);
  assert.equal(Buffer.from(keyAnchorHex(), 'hex').length, 69);
});

test('PVOPC1 challenge: fresh answer with the bound key', () => {
  const exp = new Date(Date.now() + 60_000).toISOString();
  const challenge = `PVOPC1|testnet|${ACC}|${binding.pk_sha256}|n|${exp}`;
  assert.equal(verifyChallenge({ challenge, signature_b64: sign(challenge) }, binding).ok, true);
  assert.equal(verifyChallenge({ challenge, signature_b64: sign(challenge + 'x') }, binding).ok, false);
  assert.equal(verifyChallenge({ challenge, signature_b64: sign(challenge) }, binding, { now: Date.now() + 120_000 }).ok, false);
});

test('MCP: lists verify_pq_receipt and answers initialize', async () => {
  assert.ok(TOOLS.find((t) => t.name === 'verify_pq_receipt'));
  const r = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.deepEqual(r.result.tools.map((t) => t.name), ['verify_pq_receipt', 'verify_pq_binding', 'verify_pq_ledger_head', 'verify_pq_ledger', 'verify_xchain', 'concordium_pq_keygen', 'concordium_pq_sign_register', 'concordium_pq_sign_release', 'concordium_pq_verify_release', 'concordium_pq_vault_status', 'concordium_pq_get_mandate', 'concordium_pq_check_payment']);
  assert.equal((await handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: {} })).result.serverInfo.name, 'payonce-pq-verify');
});

for (const chain of ['evm', 'solana']) {
  test(`PVOXB1 ${chain}: live record verifies offline + anchor; edited address or foreign key fails`, async () => {
    const rec = JSON.parse(readFileSync(new URL(`./xchain-${chain}.fixture.json`, import.meta.url)));
    const chainStatus = async () => ({ status: 'finalized', outcome: 'success', registeredData: xbindAnchorHex(rec.statement) });
    const ok = await verifyXBinding(rec, { account: rec.account, chain, chainStatus });
    assert.equal(ok.ok, true, JSON.stringify(ok.rows));
    assert.equal(ok.total, 3);
    const bad = structuredClone(rec); bad.foreign_signature = bad.foreign_signature.slice(0, -4) + '0000';
    assert.equal((await verifyXBinding(bad, { chainStatus })).ok, false);
    const wrongAnchor = async () => ({ status: 'finalized', outcome: 'success', registeredData: '50564f584231' + '00'.repeat(32) });
    assert.equal((await verifyXBinding(rec, { chainStatus: wrongAnchor })).ok, false);
  });
}

test('PVOR1 ledger: a signed, anchored chain_repair is accepted; an unexplained break or a bad signature fails', async () => {
  const body = { kind: 'chain_repair', format: 'PVOR1', break_seq: 3, left_seq: 2, left_hash: 'aa'.repeat(32), right_seq: 3, right_hash: 'bb'.repeat(32), right_prev: 'cc'.repeat(32) };
  body.message = repairMessage(body);
  const ml = ml_dsa65.keygen(randomBytes(32));
  const { slh_dsa_sha2_128f } = await import('@noble/post-quantum/slh-dsa.js');
  const slh = slh_dsa_sha2_128f.keygen(randomBytes(48));
  const enc = (s) => new TextEncoder().encode(s);
  body.signatures = [
    { alg: 'ML-DSA-65', signature_b64: Buffer.from(ml_dsa65.sign(enc(body.message), ml.secretKey)).toString('base64') },
    { alg: 'SLH-DSA-SHA2-128f', signature_b64: Buffer.from(slh_dsa_sha2_128f.sign(enc(body.message), slh.secretKey)).toString('base64') },
  ];
  body.anchor_tx = '11'.repeat(32);
  const keys = { ml_b64: Buffer.from(ml.publicKey).toString('base64'), slh_b64: Buffer.from(slh.publicKey).toString('base64'), pin_ml: sha(ml.publicKey), pin_slh: sha(slh.publicKey) };
  const expectHex = repairBytesHex(body);
  const chain = async () => ({ status: 'finalized', registeredData: expectHex });
  const report = { ok: true, problems: [], repairs: [{ break_seq: 3, repair_seq: 4 }] };
  const entries = { 4: { seq: 4, entry: body } };
  const ok = await verifyLedger(report, keys, { chain, entries });
  assert.equal(ok.ok, true, JSON.stringify(ok.rows.filter((r) => !r.ok)));
  const bad = structuredClone(report); bad.problems = ['seq 9: prev does not link']; bad.ok = false;
  assert.equal((await verifyLedger(bad, keys, { chain, entries })).ok, false);
  const ev = structuredClone(entries); ev[4].entry.signatures[0].signature_b64 = ev[4].entry.signatures[1].signature_b64;
  assert.equal((await verifyLedger(report, keys, { chain, entries: ev })).ok, false);
});


test('parsePayment reads a finalized EUDemo (CIS-2) transfer whose memo names a PayOnce payable', () => {
  const ws = {
    status: 'finalized', outcome: 'success',
    sender: '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs',
    to: '4Vtd6WnC487iKJBh1wL6GkCicrgyhKWcbZMjaX33eJSzTqj1Tg',
    tokenId: 'EUDemo', tokenAmount: { decimals: 6, value: '10000' },
    memo: '783d70617961626c653a34326a615a5a676436396f58634757504e6a436a5966636265345a326679657759417779664642485a4c71567a6d526a4e423a3131',
    transactionHash: '690c5e2beebd25554b81e18d014aa81c7adde3f35bff505fe0615efe536d2214',
    blockHashes: ['875d18717c9d14901a428420886abd9580e7eade5f0ed848405efdad8b78e624'],
  };
  const pay = parsePayment(ws);
  assert.equal(pay.token_id, 'EUDemo');
  assert.equal(pay.payee, ws.to);
  assert.equal(pay.amount_micro, '10000');
  assert.equal(pay.payable_id, '11');
  assert.equal(pay.book, null);
  assert.match(paymentAmountDetail(pay), /10000 EUDemo/);
  assert.equal(parsePayment({ ...ws, outcome: 'reject' }), null);
  assert.equal(parsePayment({ ...ws, memo: '00' }), null);
});

test('recordedVerdictHolds accepts an honest UNVERIFIED record and requires a name on MATCH', () => {
  assert.equal(recordedVerdictHolds({ verdict: 'UNVERIFIED', invoice_name: null }), true);
  assert.equal(recordedVerdictHolds({ verdict: 'MATCH', verified_name: 'PayOnce Labs' }), true);
  assert.equal(recordedVerdictHolds({ verdict: 'MATCH', verified_name: null }), false);
  assert.equal(recordedVerdictHolds({ verdict: 'NOPE' }), false);
});
