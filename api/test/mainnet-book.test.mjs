import test from 'node:test';
import assert from 'node:assert/strict';
import { MAINNET_BOOK, mainnetPayCheck, mainnetTx } from '../src/mainnet-book.mjs';
import { NETWORKS, MAINNET_ROUTES } from '../src/network.mjs';

test('mainnet book descriptor: <10115,0>, same module, four finalized mainnet txs with mainnet links', () => {
  assert.equal(MAINNET_BOOK.contract, '<10115,0>');
  assert.equal(MAINNET_BOOK.module_ref, '8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946');
  assert.equal(MAINNET_BOOK.txs.length, 4);
  for (const t of MAINNET_BOOK.txs) { assert.match(t.links.ccdscan, /^https:\/\/ccdscan\.io\/.*dnetwork=mainnet/); assert.ok(!/testnet/.test(JSON.stringify(t))); }
  assert.deepEqual(NETWORKS.mainnet.books, ['<10115,0>']);
  assert.ok(MAINNET_ROUTES.includes('GET /api/mainnet/book'));
});
test('co-signer gate refuses the seller paying itself, and a bad address', async () => {
  const seller = MAINNET_BOOK.seller;
  const fake = () => ({
    getConsensusStatus: async () => ({ lastFinalizedBlock: 'ab'.repeat(32) }),
    invokeContract: async () => ({ tag: 'failure', reason: { rejectReason: -9 }, returnValue: undefined }),
  });
  const r = await mainnetPayCheck({ payer: seller }, { grpc: fake });
  assert.equal(r.body.decision, 'refuse');
  assert.equal(r.body.signed, false);
  assert.equal(r.body.checks.find((c) => c.id === 'payer_not_seller').ok, false);
  assert.equal((await mainnetPayCheck({ payer: 'nope' })).status, 400);
  assert.equal((await mainnetTx('xyz')).status, 400);
});
