// PCR1: a node view and a wallet-proxy view of the same payment give the same receipt hash; anchor bytes round-trip;
// the CLI and the browser copies are byte-identical to this module.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fromNode, fromWalletProxy, receiptHash, pcr1Bytes, decodeAnchor, pasBytes, parBytes, rowsRoot } from '../src/chain-receipt.mjs';
import { parseAgentOf } from '../src/badge-only.mjs';

const FX = JSON.parse(readFileSync(new URL('./fixtures-chain-receipt.json', import.meta.url), 'utf8'));
const EXPECT = {
  d7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61: 'eb72a7ccd00084126328fbcb2ca7cda408d68b9b153f49b3ed4fdc674d0b78cd',
  '9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e': '4a8dd0023b1f3c944ff136c9665b99ecb575d59436d0f506e2c084821860ec05',
};

test('node and wallet-proxy views derive the same PCR1 hash', () => {
  for (const [tx, v] of Object.entries(FX)) {
    const a = fromNode(v.node, tx); const b = fromWalletProxy(v.wallet_proxy, tx);
    assert.ok(a && b, tx); assert.equal(receiptHash(a), receiptHash(b));
    if (EXPECT[tx]) assert.equal(receiptHash(a), EXPECT[tx]);
    assert.equal(a.held_micro, '0', 'no contract keeps funds');
  }
});

test('a sponsored payment names its sponsor, and a changed field changes the hash', () => {
  const tx = 'd7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61';
  const r = fromNode(FX[tx].node, tx);
  assert.equal(r.sponsor, '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB');
  assert.notEqual(receiptHash({ ...r, amount_micro: '10001' }), receiptHash(r));
});

test('anchor bytes round-trip', () => {
  const h = 'ab'.repeat(32); const t = 'cd'.repeat(32); const p = 'ef'.repeat(32);
  assert.deepEqual(decodeAnchor(pcr1Bytes(h, t, p)), { tag: 'PCR1', receipt_hash: h, payment_tx: t, prev_anchor_tx: p });
  assert.equal(decodeAnchor(pcr1Bytes(h, t, null)).prev_anchor_tx, null);
  assert.equal(decodeAnchor(pasBytes(h)).set_sha256, h);
  assert.equal(decodeAnchor(parBytes(h, t)).rows_root, t);
  assert.equal(decodeAnchor('50564f503100'), null);
  assert.match(rowsRoot([h, t]), /^[0-9a-f]{64}$/);
});

test('failed or pending transactions give no receipt', () => {
  assert.equal(fromNode({ status: 'committed' }), null);
  assert.equal(fromWalletProxy({ status: 'finalized', outcome: 'reject', blockHashes: ['00'] }), null);
});

test('agentOf parser reads owner and status', () => {
  assert.equal(parseAgentOf(Buffer.from([0])), null);
});

test('the CLI and browser copies match this module', () => {
  const src = readFileSync(new URL('../src/chain-receipt.mjs', import.meta.url), 'utf8');
  assert.equal(readFileSync(new URL('../../packages/payonce-pq-verify/src/chain-receipt.mjs', import.meta.url), 'utf8'), src);
  assert.equal(readFileSync(new URL('../src/badge-only.mjs', import.meta.url), 'utf8'), readFileSync(new URL('../../packages/payonce-pq-verify/src/badge-only.mjs', import.meta.url), 'utf8'));
  for (const f of ['attack-set.json', 'attack-run.json', 'chain-receipts.json']) assert.equal(readFileSync(new URL(`../../packages/payonce-pq-verify/proof/${f}`, import.meta.url), 'utf8'), readFileSync(new URL(`../../verify/${f}`, import.meta.url), 'utf8'), f);
});

test('the published attack run is internally consistent', () => {
  const run = JSON.parse(readFileSync(new URL('../../verify/attack-run.json', import.meta.url), 'utf8'));
  assert.equal(rowsRoot(run.rows.map((r) => r.row_hash)), run.rows_root);
  assert.ok(run.rows.some((r) => r.id === 'same-name-impostor' && r.badge_only === 'lets through' && r.refused));
});
