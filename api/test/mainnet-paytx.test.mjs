import test from 'node:test';
import assert from 'node:assert/strict';
import { walletJson, entrySchemas, mainnetPayTx } from '../src/mainnet-book.mjs';
import { serAcknowledgePayee, serPayableKey } from '../src/vop-chain.mjs';
const S = '3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo';
test('mainnet wallet parameters round-trip through the module schema', async () => {
  const sc = await entrySchemas();
  const ack = walletJson(serAcknowledgePayee({ seller: S, payee: S, version: 2, verdict: 1, evidence_hash: 'ab'.repeat(32) }), sc.ack);
  assert.equal(ack.seller, S); assert.equal(ack.version, 2);
  const pay = walletJson(serPayableKey({ seller: S, payable_id: 2n }), sc.pay);
  assert.equal(pay.seller, S); assert.equal(pay.payable_id, 2);
});
test('mainnet pay tx: input validation, and the seller cannot pay itself', async () => {
  assert.equal((await mainnetPayTx({ payer: 'x', name: 'A' })).status, 400);
  assert.equal((await mainnetPayTx({ payer: S, name: '' })).status, 400);
  assert.equal((await mainnetPayTx({ payer: S, name: 'A', payable_id: '-1' })).status, 400);
  assert.equal((await mainnetPayTx({ payer: S, name: 'A' })).body.error, 'self_payment');
});
