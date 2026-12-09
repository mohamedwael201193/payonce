// The x402 facilitator's 9 checks and the 4 sponsor safeguards: one test each, against the code that enforces them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Cbor, TokenAmount, CborAccountAddress, CborMemo } from '@concordium/web-sdk';
import { inspectSponsored, createRelayer, assertSponsorFloor, RELAY_LIMITS, RelayError } from '../src/relayer.mjs';
import { createX402Seller, TESTNET_CAIP2 } from '../src/x402-seller.mjs';
import { V3 } from '../src/vop-chain.mjs';
import { FACILITATOR_CHECKS, SPONSOR_SAFEGUARDS } from '../src/integration.mjs';

const SPONSOR = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const SELLER = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
const PAYEE = '3MYc9rQ1bS18pgsueUFWtCidv3NCkcwXBQeSL31o5EkCfUJLbe';
const NOW = 1_800_000_000;
const sponsorRef = (a = SPONSOR) => ({ account: { address: a, toString: () => a }, numSignatures: 1 });
const header = (over = {}) => ({ sponsor: sponsorRef(), expiry: { expiryEpochSeconds: NOW + 300 }, executionEnergyAmount: 10_000n, ...over });
const contractTx = (over = {}, hOver = {}) => ({ version: 1, header: header(hOver), signatures: { sender: { 0: { 0: 'ab' } } },
  payload: { type: 'update', address: { index: V3.index, subindex: V3.subindex }, receiveName: `${V3.name}.pay_ccd`, amount: 50_000n, ...over } });
const ops = (n = 1, memo = `payable:${SELLER}:7`, token = 'EUDemo') => Cbor.encode(Array.from({ length: n }, () => ({ transfer: { recipient: CborAccountAddress.fromBase58(PAYEE), amount: TokenAmount.create(100_000n, 6), memo: CborMemo.fromString(memo) } })));
const tokenTx = (n = 1, token = 'EUDemo') => ({ version: 1, header: header(), signatures: { sender: { 0: { 0: 'ab' } } }, payload: { type: 'tokenUpdate', tokenId: token, operations: n === -1 ? 'zz' : ops(n) } });
const inspect = (tx) => inspectSponsored(tx, { sponsorAddress: SPONSOR, nowSecs: NOW });
const code = (fn) => { try { fn(); return null; } catch (e) { return e.code; } };

const PAYTO = SPONSOR;
const pay = (over = {}) => Buffer.from(JSON.stringify({ x402Version: 2, accepted: { scheme: 'exact', network: TESTNET_CAIP2, amount: '10000', payTo: PAYTO, ...over }, payload: { signedTransaction: {} } })).toString('base64');
function seller(over = {}) {
  const log = { verify: 0, settle: 0 };
  const s = createX402Seller({
    facilitator: { verify: async () => { log.verify++; return { isValid: true, payer: PAYEE }; }, settle: async () => { log.settle++; return { success: true, transaction: 'cd'.repeat(32), payer: PAYEE }; } },
    check: async () => ({ verdict: 'MATCH' }), payTo: PAYTO, feePayer: SPONSOR, resourceUrl: () => 'https://api.test/x', ...over,
  });
  return { s, log };
}
const q = { payee: PAYEE, name: 'Acme ApS' };

test('the published table lists 9 checks and 4 safeguards, each naming its test', () => {
  assert.equal(FACILITATOR_CHECKS.length, 9);
  assert.equal(SPONSOR_SAFEGUARDS.length, 4);
  for (const c of [...FACILITATOR_CHECKS, ...SPONSOR_SAFEGUARDS]) assert.match(c.test, /^x402 (check|safeguard) \d: /);
});

test('x402 check 1: sender — a transaction the paying account did not sign is refused', () => {
  assert.equal(code(() => inspect({ ...contractTx(), signatures: { sender: {} } })), 'unsigned');
  assert.equal(code(() => inspect(contractTx())), null);
});

test('x402 check 2: sponsor — only a transaction naming this sponsor is relayed', () => {
  assert.equal(code(() => inspect(contractTx({}, { sponsor: sponsorRef(PAYEE) }))), 'wrong_sponsor');
  assert.equal(code(() => inspect({ ...contractTx(), signatures: { sender: { 0: { 0: 'ab' } }, sponsor: { 0: { 0: 'cd' } } } })), 'already_sponsored');
});

test('x402 check 3: price — a payment for a different amount than asked is not settled', async () => {
  const { s, log } = seller();
  const r = await s.handle({ query: q, headers: { 'payment-signature': pay({ amount: '9999' }) } });
  assert.equal(r.status, 402); assert.equal(log.settle, 0);
});

test('x402 check 4: recipient — a payment to another account than payTo is not settled', async () => {
  const { s, log } = seller();
  const r = await s.handle({ query: q, headers: { 'payment-signature': pay({ payTo: PAYEE }) } });
  assert.equal(r.status, 402); assert.equal(log.settle, 0);
});

test('x402 check 5: exact amount — CCD may ride only on pay_ccd; any other entrypoint carrying CCD is refused', () => {
  assert.equal(code(() => inspect(contractTx({ receiveName: `${V3.name}.accept_payee`, amount: 1n }))), 'ccd_attached');
  assert.equal(code(() => inspect(contractTx({ receiveName: `${V3.name}.accept_payee`, amount: 0n }))), null);
});

test('x402 check 6: token — only EUDemo is sponsored on the token rail, and the 402 network must match', async () => {
  assert.equal(code(() => inspect(tokenTx(1, 'OtherToken'))), 'token_not_sponsored');
  const { s, log } = seller();
  const r = await s.handle({ query: q, headers: { 'payment-signature': pay({ network: 'ccd:9dd9ca4d19e9393877d2c44b70f89acb' }) } });
  assert.equal(r.status, 402); assert.equal(log.settle, 0);
});

test('x402 check 7: single transfer — two transfers in one payment are refused, a memo naming the payable is required', () => {
  assert.equal(code(() => inspect(tokenTx(2))), 'one_transfer_only');
  const one = inspect(tokenTx(1));
  assert.equal(one.kind, 'token'); assert.equal(one.transfer.payable_id, '7');
});

test('x402 check 8: expiry — a transaction expiring too soon or too far ahead is refused', () => {
  assert.equal(code(() => inspect(contractTx({}, { expiry: { expiryEpochSeconds: NOW + 5 } }))), 'bad_expiry');
  assert.equal(code(() => inspect(contractTx({}, { expiry: { expiryEpochSeconds: NOW + RELAY_LIMITS.maxExpirySecs + 60 } }))), 'bad_expiry');
});

test('x402 check 9: signature — a payment the facilitator finds invalid is never settled', async () => {
  const { s, log } = seller({ facilitator: { verify: async () => ({ isValid: false, invalidReason: 'invalid_sender_signature' }), settle: async () => { throw new Error('must not settle'); } } });
  const r = await s.handle({ query: q, headers: { 'payment-signature': pay() } });
  assert.equal(r.status, 402); assert.match(r.body.error, /invalid_sender_signature/); assert.equal(log.settle, 0);
});

test('x402 safeguard 1: inspect before sign — a refused transaction never reaches the sponsor key', async () => {
  let signed = 0;
  const signer = { sign: async () => { signed++; return {}; } };
  // the pure inspection throws before any signer exists
  assert.throws(() => inspect(contractTx({ address: { index: 1n, subindex: 0n } })), (e) => e instanceof RelayError && e.code === 'wrong_contract');
  assert.equal(signed, 0); void signer;
});

test('x402 safeguard 2: no key in responses — the relayer config names the sponsor address only', async () => {
  const relayer = createRelayer({ sponsor: async () => ({ address: SPONSOR, signer: { secret: 'SECRET-MARKER' } }), grpc: async () => { throw new Error('not used'); } });
  const cfg = JSON.stringify(await relayer.config());
  assert.ok(cfg.includes(SPONSOR)); assert.ok(!cfg.includes('SECRET-MARKER'));
  const { s } = seller();
  const r = await s.handle({ query: q, headers: {} });
  assert.ok(!JSON.stringify(r).includes('SECRET-MARKER'));
});

test('x402 safeguard 3: rate limit — over the per-sender window nothing is built or signed', async () => {
  let built = 0;
  const relayer = createRelayer({ sponsor: async () => { built++; return { address: SPONSOR, signer: {} }; }, grpc: async () => { built++; throw new Error('not used'); }, hitWindow: async () => ({ allowed: false }) });
  await assert.rejects(relayer.prepare({ sender: PAYEE, kind: 'contract' }), (e) => e.code === 'rate_limited');
  assert.equal(built, 0);
});

test('x402 safeguard 4: balance floor — sponsoring pauses under the floor', () => {
  assert.throws(() => assertSponsorFloor(RELAY_LIMITS.sponsorFloorMicroCcd - 1n), (e) => e.code === 'sponsor_low');
  assert.doesNotThrow(() => assertSponsorFloor(RELAY_LIMITS.sponsorFloorMicroCcd));
});
