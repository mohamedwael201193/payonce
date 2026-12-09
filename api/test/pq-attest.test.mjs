import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as m from '../src/pq-receipt.mjs';
import { createPqAttest, payableIdOfPayment, parsePayment, parseBinding, PqAttestError, isFallbackRecord } from '../src/pq-attest.mjs';
import { verifyReceipt, survivesQDay } from '../src/pq-verify.mjs';
import { createLedger } from '../src/vop-ledger.mjs';

const PAY = '15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc';
const BIND = 'abaa870c3eb213cdb5ed44469526e7a1f8ab6b1c4f5bf983656f3cf8928fc1f0';
const fx = (h) => JSON.parse(readFileSync(new URL(`./fixtures/wp-${h}.json`, import.meta.url)));
const DEVMO = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
const ANCHOR = '51e667cb0f12d5a374e630408ddff327575a96fa120dbe09a0e06a6a1e48f7db';
const BOOKS = ['<13172,0>', '<13173,0>'];

function memKv() {
  const ns = new Map();
  const t = (n) => { if (!ns.has(n)) ns.set(n, new Map()); return ns.get(n); };
  return { get: async (n, k) => t(n).get(k) ?? null, put: async (n, k, v) => { t(n).set(k, v); }, list: async (n) => [...t(n)].map(([key, value]) => ({ key, value })) };
}
const check = { verdict: 'MATCH', payable: true, verified_name: 'devmo', verified_country: 'EG', identity_kind: 'business', standin: false, evidence_hash: 'd3'.repeat(32), checked_at: '2026-12-03T18:00:00.000Z', subject: { invoice_name: 'devmo', book: { proof_anchor: ANCHOR, idp_index: 2 } } };

function setup() {
  const kv = memKv();
  const ledger = createLedger({ kv, send: async () => ({ txHash: 'aa'.repeat(32) }), status: async () => ({}) });
  const keys = m.pqKeysFrom({ secret: 'test-only' }); const slh = m.slhKeysFrom({ secret: 'test-only' });
  const chain = async (h) => fx(h);
  const svc = createPqAttest({ pq: async () => ({ keys, slh, m }), txStatus: chain, check: async () => check, findBindTx: async () => BIND, ledger, kv, books: BOOKS, now: () => Date.parse('2026-12-03T19:00:00Z') });
  return { kv, ledger, keys, slh, chain, svc, pk: { ml_b64: m.publicKeyInfo(keys).public_key_b64, slh_b64: m.slhPublicKeyInfo(slh).public_key_b64 } };
}

test('parsePayment reads the real devmo pay_ccd: book 13173, payee, 1 CCD, registry agentOf cross-call', () => {
  const p = parsePayment(fx(PAY), BOOKS);
  assert.equal(p.book, '<13173,0>'); assert.equal(p.payee, DEVMO); assert.equal(p.amount_micro, '1000000');
  assert.equal(p.registry_call.contract, '<12802,0>'); assert.equal(p.block_hash, 'a0e6dc7a6fb5d23a13a84abd0364428bd7b482df2ad80268bd5c2d8e42b2ad2d');
  assert.equal(parsePayment(fx(PAY), ['<1,0>']), null);
  assert.equal(parsePayment({ ...fx(PAY), outcome: 'reject' }, BOOKS), null);
});

test('parsePayment reads a finalized EUDemo transfer whose memo names a PayOnce payable', () => {
  const ws = {
    status: 'finalized', outcome: 'success',
    sender: '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs',
    to: '4Vtd6WnC487iKJBh1wL6GkCicrgyhKWcbZMjaX33eJSzTqj1Tg',
    tokenId: 'EUDemo', tokenAmount: { decimals: 6, value: '10000' },
    memo: '783d70617961626c653a34326a615a5a676436396f58634757504e6a436a5966636265345a326679657759417779664642485a4c71567a6d526a4e423a3131',
    transactionHash: '690c5e2beebd25554b81e18d014aa81c7adde3f35bff505fe0615efe536d2214',
    blockHashes: ['875d18717c9d14901a428420886abd9580e7eade5f0ed848405efdad8b78e624'],
  };
  const p = parsePayment(ws, BOOKS);
  assert.equal(p.token_id, 'EUDemo');
  assert.equal(p.payee, ws.to);
  assert.equal(p.amount_micro, '10000');
  assert.equal(p.payable_id, '11');
  assert.equal(p.entrypoint, 'token_transfer');
  assert.equal(p.block_hash, ws.blockHashes[0]);
  assert.equal(parsePayment({ ...ws, outcome: 'reject' }, BOOKS), null);
  assert.equal(parsePayment({ ...ws, memo: '00' }, BOOKS), null);
});

test('parseBinding requires the payee as signer and the proof_anchor in accept_payee', () => {
  const b = parseBinding(fx(BIND), { payee: DEVMO, book: '<13173,0>', proofAnchor: ANCHOR });
  assert.equal(b.proof_anchor, ANCHOR); assert.equal(b.signer, DEVMO);
  assert.equal(parseBinding(fx(BIND), { payee: 'x', book: '<13173,0>', proofAnchor: ANCHOR }), null);
  assert.equal(parseBinding(fx(BIND), { payee: DEVMO, book: '<13173,0>', proofAnchor: 'ff'.repeat(32) }).proof_anchor, null);
});

test('attest builds a dual-PQ receipt that verifies keylessly, pins both blocks and lands in the ledger', async () => {
  const { svc, ledger, pk, chain } = setup();
  const r = await svc.attest({ payment_tx: PAY, check });
  assert.match(r.message, /^PVOPQ2\|[0-9a-f]{64}\|1\|a0e6dc7a/);
  assert.deepEqual(r.signatures.map((s) => s.alg), ['ML-DSA-65', 'SLH-DSA-SHA2-128f']);
  assert.equal(r.record.verdict.source, 'at_payment');
  assert.deepEqual(r.record.history_pins.map((p) => p.of), ['payment', 'payee_binding']);
  const led = (await ledger.entries({ from: 1, limit: 1 }))[0];
  const v = await verifyReceipt(r, { ...pk, pin_ml: r.record.pq_keys_sha256.ml_dsa_65, pin_slh: r.record.pq_keys_sha256.slh_dsa_sha2_128f }, { chain, ledgerEntry: led });
  assert.equal(v.ok, true, JSON.stringify(v.rows.filter((x) => !x.ok)));
  const again = await svc.attest({ payment_tx: PAY, check });
  assert.equal(again.existing, true); assert.equal(again.record_sha256, r.record_sha256);
});

test('tampering, a wrong key, or a rewritten block all fail; Q-day mode keeps only SHA-256 + PQ rows', async () => {
  const { svc, pk, chain } = setup();
  const r = await svc.attest({ payment_tx: PAY, check });
  const bad = structuredClone(r); bad.record.payment.payee = bad.record.payment.payer;
  assert.equal((await verifyReceipt(bad, pk)).ok, false);
  const other = { ml_b64: m.publicKeyInfo(m.pqKeysFrom({ secret: 'evil' })).public_key_b64, slh_b64: m.slhPublicKeyInfo(m.slhKeysFrom({ secret: 'evil' })).public_key_b64 };
  assert.equal((await verifyReceipt(r, other)).ok, false);
  const rewritten = async (h) => ({ ...fx(h), blockHashes: ['00'.repeat(32)] });
  const v = await verifyReceipt(r, pk, { chain: rewritten });
  assert.equal(v.ok, false);
  assert.ok(v.rows.some((x) => /pinned block/.test(x.label) && !x.ok));
  const good = await verifyReceipt(r, pk, { chain });
  const kept = good.q_day.filter((x) => x.survives);
  assert.ok(kept.length >= 5 && kept.every((x) => x.ok));
  assert.ok(good.q_day.some((x) => !x.survives && x.rests_on.includes('ed25519')));
  assert.equal(survivesQDay({ rests_on: ['sha256', 'ml-dsa'] }), true);
});

test('refuses non-payments and bad input without signing anything', async () => {
  const { svc } = setup();
  await assert.rejects(svc.attest({ payment_tx: 'zz' }), (e) => e instanceof PqAttestError && e.code === 'bad_tx');
  await assert.rejects(svc.attest({ payment_tx: BIND, check }), (e) => e.code === 'not_a_payment');
  await assert.rejects(svc.get(PAY), (e) => e.code === 'no_receipt');
});

test('SLH-DSA key is deterministic, 32-byte public key, and independent of the ML-DSA key', () => {
  const a = m.slhPublicKeyInfo(m.slhKeysFrom({ secret: 's' })); const b = m.slhPublicKeyInfo(m.slhKeysFrom({ secret: 's' }));
  assert.equal(a.public_key_sha256, b.public_key_sha256); assert.equal(a.bytes, 32); assert.equal(a.standard, 'NIST FIPS 205');
  assert.equal(m.slhKeysFrom({}), null);
});

import { createKeyAnchor, createPqSweep, keyAnchorHex } from '../src/pq-attest.mjs';

test('key anchor: PVOK1 + both fingerprints, sent once; unknown status is never resent; not-sent may retry', async () => {
  const kv = memKv(); kv.putIfAbsent = async (n, k, v) => { if (await kv.get(n, k)) return false; await kv.put(n, k, v); return true; };
  let sends = 0; let mode = 'notSent';
  const send = async (hex) => { sends++; if (mode === 'notSent') { const e = new Error('UNAVAILABLE'); e.notSent = true; throw e; } if (mode === 'unknown') throw new Error('timeout'); return { txHash: 'bb'.repeat(32), hex }; };
  const a = createKeyAnchor({ kv, send, keyHashes: async () => ({ ml: '11'.repeat(32), slh: '22'.repeat(32) }) });
  assert.equal((await a.ensure()).state, 'failed_not_sent');
  mode = 'unknown'; assert.equal((await a.ensure()).state, 'unknown');
  mode = 'ok'; const r = await a.ensure();
  assert.equal(r.state, 'unknown'); assert.equal(sends, 2);
  assert.equal(r.data_hex, keyAnchorHex('11'.repeat(32), '22'.repeat(32)));
  assert.equal(Buffer.from(r.data_hex, 'hex').length, 69);
  const kv2 = memKv(); kv2.putIfAbsent = kv.putIfAbsent.bind(null); kv2.putIfAbsent = async (n, k, v) => { if (await kv2.get(n, k)) return false; await kv2.put(n, k, v); return true; };
  const b = createKeyAnchor({ kv: kv2, send: async () => ({ txHash: 'cc'.repeat(32) }), keyHashes: async () => ({ ml: '11'.repeat(32), slh: '22'.repeat(32) }) });
  const [x, y] = await Promise.all([b.ensure(), b.ensure()]);
  assert.equal(x.tx_hash, 'cc'.repeat(32)); assert.equal(y.tx_hash, 'cc'.repeat(32)); assert.equal((await b.ensure()).state, 'sent');
});

test('sweep attests wallet payments with the payee name, skips non-payments once, never re-attests', async () => {
  const { svc, kv } = setup();
  const calls = [];
  const sw = createPqSweep({
    attest: (a) => { calls.push(a); return svc.attest({ ...a, check }); }, kv, books: BOOKS, txStatus: async (h) => fx(h),
    listPayTxs: async () => [PAY, BIND], nameFor: async () => ({ name: 'devmo', source: 'payee_proven_name' }),
  });
  const r1 = await sw.sweep();
  assert.deepEqual(r1.attested.map((x) => x.tx), [PAY]); assert.deepEqual(r1.skipped, [BIND]);
  assert.equal(calls[0].name_source, 'payee_proven_name');
  const r2 = await sw.sweep();
  assert.equal(r2.attested.length, 0); assert.equal(r2.skipped.length, 0);
});

test('the ledger head message also verifies under SLH-DSA', () => {
  const keys = m.pqKeysFrom({ secret: 'x' }); const slh = m.slhKeysFrom({ secret: 'x' });
  const msg = m.headMessage({ seq: 7, hash: 'ab'.repeat(32), anchor_tx: null });
  const s = m.dualSign(keys, slh, msg)[1];
  assert.equal(m.verifyOne(s, msg, m.slhPublicKeyInfo(slh).public_key_b64), true);
});


test('attest supersede keeps the fallback record and issues a new one', async () => {
  const { svc, kv } = setup();
  const first = await svc.attest({ payment_tx: PAY, name: 'invoice payee', name_source: 'invoice_fallback' });
  assert.equal(isFallbackRecord(first), true);
  const again = await svc.attest({ payment_tx: PAY, name: 'devmo' });
  assert.equal(again.existing, true);
  assert.equal(again.record_sha256, first.record_sha256);
  const fresh = await svc.attest({ payment_tx: PAY, name: 'devmo', name_source: 'invoice_name', supersede: 'fallback' });
  assert.equal(fresh.existing, undefined);
  assert.notEqual(fresh.record_sha256, first.record_sha256);
  assert.equal(fresh.supersedes, first.record_sha256);
  assert.equal(fresh.record.verdict.invoice_name, 'devmo');
  const prior = await svc.get(PAY, { record: first.record_sha256 });
  assert.equal(prior.record_sha256, first.record_sha256);
  assert.equal(prior.superseded_by, fresh.record_sha256);
  assert.deepEqual(prior.record, first.record);
  const current = await svc.get(PAY);
  assert.equal(current.record_sha256, fresh.record_sha256);
  const listed = await svc.priors(PAY);
  assert.equal(listed.items[0].record_sha256, first.record_sha256);
  const no = await svc.attest({ payment_tx: PAY, name: 'other', supersede: 'fallback' });
  assert.equal(no.existing, true);
  assert.equal(no.record_sha256, fresh.record_sha256);
});

test('payableIdOfPayment reads the payable id from the pay_ccd parameter', () => {
  const ws = { trace: [{ type: 'updated', receiveName: 'payable_registry_v3.pay_ccd', message: '8f069b2c09e479346bcf3a5a3d580fc33e26152da60a7d8a332c67e7d81b210664dd1062ed000000' }] };
  assert.equal(payableIdOfPayment(ws), '1019552521572');
  assert.equal(payableIdOfPayment({ trace: [] }), null);
  assert.equal(payableIdOfPayment({ trace: [{ type: 'updated', receiveName: 'x.pay_ccd', message: 'abcd' }] }), null);
});

test('a record that took the verdict of another payment link is re-issued from the link of the payable it paid', async () => {
  const { kv, ledger, keys, slh, chain } = setup();
  let ctx = { verdict: 'CLOSE_MATCH', name: 'devmo', check: null };
  const svc = createPqAttest({ pq: async () => ({ keys, slh, m }), txStatus: chain, check: async () => check, findBindTx: async () => BIND, ledger, kv, books: BOOKS, paymentContext: async () => ctx, now: () => Date.parse('2026-12-03T19:00:00Z') });
  const wrong = await svc.attest({ payment_tx: PAY, name: 'devmo', supersede: 'fallback' });
  assert.equal(wrong.record.verdict.verdict, 'CLOSE_MATCH');
  ctx = { verdict: 'MATCH', name: 'devmo', check: null };
  const fixed = await svc.attest({ payment_tx: PAY, name: 'devmo', supersede: 'fallback' });
  assert.equal(fixed.record.verdict.verdict, 'MATCH');
  assert.equal(fixed.supersedes, wrong.record_sha256);
  assert.equal((await svc.get(PAY, { record: wrong.record_sha256 })).superseded_by, fixed.record_sha256);
  const again = await svc.attest({ payment_tx: PAY, name: 'devmo', supersede: 'fallback' });
  assert.equal(again.existing, true);
});

test('a mainnet payment gets a PVOPQ2 record labelled mainnet, signed and verifiable against the mainnet book', async () => {
  const T = 'd605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3';
  const kv = memKv();
  const ledger = createLedger({ kv, send: async () => ({ txHash: 'aa'.repeat(32) }), status: async () => ({}) });
  const keys = m.pqKeysFrom({ secret: 'test-only' }); const slh = m.slhKeysFrom({ secret: 'test-only' });
  const seen = [];
  const svc = createPqAttest({
    pq: async () => ({ keys, slh, m }), txStatus: async () => { throw new Error('testnet reader must not be used'); }, check: async () => { throw new Error('testnet check must not be used'); },
    findBindTx: async () => null, ledger, kv, books: BOOKS,
    mainnet: { txStatus: async (h) => { seen.push(h); return fx(h); }, books: ['<10115,0>'], check: async () => check, findBindTx: async () => null },
  });
  const rec = await svc.attest({ payment_tx: T, name: 'x', network: 'mainnet' });
  assert.equal(rec.record.network, 'mainnet');
  assert.equal(rec.record.payment.book, '<10115,0>');
  assert.equal(rec.record.payment.amount_micro, '10000');
  assert.equal((await svc.get(T)).record_sha256, rec.record_sha256);
  const pk = { ml_b64: m.publicKeyInfo(keys).public_key_b64, slh_b64: m.slhPublicKeyInfo(slh).public_key_b64 };
  const v = await verifyReceipt(rec, { ...pk, pin_ml: m.publicKeyInfo(keys).public_key_sha256, pin_slh: m.slhPublicKeyInfo(slh).public_key_sha256 }, { chain: async (h) => fx(h), books: ['<10115,0>'] });
  assert.equal(v.ok, true, JSON.stringify(v.rows?.filter((r) => !r.ok)));
  await assert.rejects(() => createPqAttest({ pq: async () => ({ keys, slh, m }), txStatus: async () => fx(T), check: async () => check, findBindTx: async () => null, ledger, kv: memKv(), books: BOOKS }).attest({ payment_tx: T, name: 'x', network: 'mainnet' }), (e) => e.code === 'network_unsupported');
});
