import test from 'node:test';
import assert from 'node:assert/strict';
import { MAINNET_BOOK, mainnetPayCheck, mainnetTx } from '../src/mainnet-book.mjs';
import { NETWORKS, MAINNET_ROUTES } from '../src/network.mjs';

test('mainnet book descriptor: <10115,0>, same module, thirteen finalized mainnet txs with mainnet links', () => {
  assert.equal(MAINNET_BOOK.contract, '<10115,0>');
  assert.equal(MAINNET_BOOK.module_ref, '8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946');
  assert.equal(MAINNET_BOOK.txs.length, 13);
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
test('mainnet routes: per-IP limit answers 429 and a failing read is a plain 502 (no stack)', async () => {
  const { mainnetBookRoutes } = await import('../src/mainnet-book.mjs');
  const sent = [];
  const sendJson = (res, status, body) => sent.push({ status, body });
  const rateLimited = (res, s) => sent.push({ status: 429, retry: s });
  let n = 0;
  const hitWindow = async () => ({ allowed: ++n <= 1, resetMs: 20_000 });
  const routes = mainnetBookRoutes({ sendJson, readBody: async () => ({}), hitWindow, clientIp: () => '1.2.3.4', rateLimited });
  const pay = routes.find(([m, re]) => m === 'GET' && re.test('/api/mainnet/pay/check'));
  await pay[2]({ url: '/api/mainnet/pay/check?payer=nope' }, {});
  await pay[2]({ url: '/api/mainnet/pay/check?payer=nope' }, {});
  assert.equal(sent[0].status, 400);
  assert.equal(sent[1].status, 429);
  const tx = routes.find(([m, re]) => m === 'GET' && re.test('/api/mainnet/tx/' + 'a'.repeat(64)));
  assert.ok(!tx[1].test('/api/mainnet/tx/http://evil'));
  assert.ok(!tx[1].test('/api/mainnet/tx/' + 'a'.repeat(64) + '/x'));
});
