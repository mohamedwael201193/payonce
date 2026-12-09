import test from 'node:test';
import assert from 'node:assert/strict';
import { layeredClient } from '../src/layered.mjs';

const src = (name, ok) => ({ name, client: { getBlockItemStatus: async () => { if (!ok.status) throw new Error('down'); return { from: name }; }, invokeContract: async () => { if (!ok.invoke) throw new Error('no dry run'); return { from: name }; } } });

test('all: reads go native -> public -> relay, and each row names the sources that answered', async () => {
  const c = layeredClient([src('native', {}), src('public', { status: true }), src('relay', { status: true, invoke: true })]);
  c.rowStart();
  assert.equal((await c.getBlockItemStatus('x')).from, 'public');
  assert.equal(c.rowSources(), 'public (wallet-proxy/CCDScan)');
  assert.equal((await c.invokeContract({})).from, 'relay');
  assert.equal(c.rowSources(), 'public (wallet-proxy/CCDScan) + PayOnce relay');
  c.rowStart();
  assert.equal(c.rowSources(), 'none');
  const n = layeredClient([src('native', { status: true }), src('public', { status: true }), src('relay', { status: true })]);
  n.rowStart(); await n.getBlockItemStatus('x'); assert.equal(n.rowSources(), 'native node');
  await assert.rejects(() => layeredClient([src('public', {})]).invokeContract({}), /no dry run/);
});
