import test from 'node:test';
import assert from 'node:assert/strict';
import { networkOf, NETWORKS, MAINNET_HISTORY_ANCHORS, anchorValue, parseAnchorValue, mainnetHistory, routeMainnet, txLinks } from '../src/network.mjs';

test('networkOf defaults to testnet; only explicit mainnet flips', () => {
  for (const v of [undefined, null, '', 'testnet', 'Testnet', 'junk']) assert.equal(networkOf(v), 'testnet');
  for (const v of ['mainnet', 'Mainnet', ' MAINNET ']) assert.equal(networkOf(v), 'mainnet');
});

test('explorer links never cross networks', () => {
  const h = 'ab'.repeat(32);
  const m = txLinks('mainnet', h); const t = txLinks('testnet', h);
  assert.ok(m.ccdscan.startsWith('https://ccdscan.io/') && m.ccdscan.includes('dnetwork=mainnet') && m.explorer.includes('/mainnet/'));
  assert.ok(t.ccdscan.startsWith('https://testnet.ccdscan.io/') && t.explorer.includes('/testnet/'));
  assert.ok(!JSON.stringify(NETWORKS.mainnet).includes('testnet'));
  assert.ok(!JSON.stringify(MAINNET_HISTORY_ANCHORS).includes('testnet'));
  assert.deepEqual(NETWORKS.mainnet.business_idps, [3]);
});

test('anchor value round-trips', () => {
  const a = MAINNET_HISTORY_ANCHORS[0];
  const p = parseAnchorValue(anchorValue(a));
  assert.equal(p.root, a.root); assert.equal(p.merkle_root, a.merkle_root); assert.equal(p.statement_sha256, a.statement_sha256);
  assert.equal(parseAnchorValue('nope'), null);
});

test('mainnet history reads the registry value back and compares it', async () => {
  const a = MAINNET_HISTORY_ANCHORS[0];
  const fetchImpl = async () => new Response(JSON.stringify({ result: { content: [{ type: 'text', text: JSON.stringify({ value_text: anchorValue(a) }) }] } }), { status: 200 });
  const h = await mainnetHistory({ fetchImpl, now: () => 1e15 });
  assert.equal(h.network, 'mainnet');
  assert.equal(h.live.matches_latest_anchor, true);
  assert.ok(h.anchors[0].links.ccdscan.includes('dnetwork=mainnet'));
  assert.ok(!JSON.stringify(h).includes('testnet'));
});

test('routeMainnet: testnet untouched, mainnet never gets testnet data', async () => {
  const sent = [];
  const sendJson = (res, s, b) => sent.push([s, b]);
  const u = (p) => new URL(p, 'http://x');
  assert.equal(await routeMainnet({ method: 'GET' }, u('/api/stats'), { sendJson }, {}), false);
  assert.equal(await routeMainnet({ method: 'GET' }, u('/api/stats?network=testnet'), { sendJson }, {}), false);
  assert.equal(await routeMainnet({ method: 'GET' }, u('/api/vop/check?network=mainnet'), { sendJson }, {}), false);
  assert.equal(await routeMainnet({ method: 'GET' }, u('/api/stats?network=mainnet'), { sendJson }, {}), true);
  assert.equal(sent[0][0], 400); assert.equal(sent[0][1].code, 'testnet_route');
  assert.equal(await routeMainnet({ method: 'GET' }, u('/api/config?network=mainnet'), { sendJson }, {}), true);
  assert.equal(sent[1][1].network, 'mainnet'); assert.ok(!JSON.stringify(sent[1][1]).includes('ccdexplorer.io/testnet'));
});
