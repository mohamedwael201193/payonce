import test from 'node:test';
import assert from 'node:assert/strict';
import { anchorValue, parseAnchorValue, checkMainnetAnchor } from '../src/mainnet-anchor.mjs';

test('anchor value format round-trips', () => {
  const a = { root: 14, tree_size: 29259, merkle_root: 'a'.repeat(64), statement_sha256: 'b'.repeat(64) };
  assert.deepEqual(parseAnchorValue(anchorValue(a)), a);
  assert.equal(parseAnchorValue('PVOHR1 root=x'), null);
});

test('a tampered mainnet value fails', async () => {
  const a = { root: 1, tree_size: 2, merkle_root: 'a'.repeat(64), statement_sha256: 'b'.repeat(64), tx: 'c'.repeat(64) };
  const fetchImpl = async (u) => {
    u = String(u);
    if (u.includes('/api/history?network=mainnet')) return Response.json({ network: 'mainnet', anchors: [a] });
    if (u.includes('submissionStatus')) return Response.json({ status: 'finalized', outcome: 'success', blockHashes: ['d'], trace: [{ type: 'updated', address: { index: 10082, subindex: 0 }, receiveName: 'CIS-8004.setMetadata', message: '08' + 'ff'.repeat(8) }] });
    if (u.includes('/api/history/roots')) return Response.json({ roots: [] });
    return new Response(JSON.stringify({ result: { content: [{ text: JSON.stringify({ value_text: 'PVOHR1 root=9 size=2 merkle=' + 'e'.repeat(64) + ' stmt=' + 'b'.repeat(64) }) }] } }));
  };
  const r = await checkMainnetAnchor({ api: 'http://x', fetchImpl, history: async () => ({ ok: false }) });
  assert.equal(r.ok, false);
  assert.ok(r.rows.find((x) => /writes agent/.test(x.label)).ok === false);
  assert.ok(r.rows.find((x) => /Registry value/.test(x.label)).ok === false);
});
