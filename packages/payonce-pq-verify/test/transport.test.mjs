import test from 'node:test';
import assert from 'node:assert/strict';
import { autoNodeClient, DEFAULT_GRPC_WEB } from '../src/chain-verify.mjs';

test('auto transport: unreachable native node -> relay', async () => {
  const t = await autoNodeClient({ probe: async () => false });
  assert.equal(t.switched, true); assert.equal(t.mode, 'grpc-web'); assert.ok(t.via.includes(DEFAULT_GRPC_WEB));
});
test('auto transport: reachable native node -> native', async () => {
  const t = await autoNodeClient({ probe: async () => true });
  assert.equal(t.switched, false); assert.equal(t.mode, 'native');
});
test('auto transport: explicit --node is honoured', async () => {
  const t = await autoNodeClient({ explicitNode: true, probe: async () => false });
  assert.equal(t.mode, 'native');
});
