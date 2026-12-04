// verify_pq_receipt arguments: `tx` / `tx_hash` are aliases of `payment_tx`; unknown arguments are an error,
// never a silent answer about the latest receipt (judge D-4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePqReceiptTx } from '../src/tool-args.mjs';
import { callTool, handle } from '../bin/payonce-pq-mcp.mjs';

const A = '15e1c963'.padEnd(64, 'a');
const B = 'e50e8fbf'.padEnd(64, 'b');

test('resolvePqReceiptTx: payment_tx and its aliases resolve to the same tx', () => {
  assert.deepEqual(resolvePqReceiptTx({ payment_tx: A }), { tx: A });
  assert.deepEqual(resolvePqReceiptTx({ tx: A.toUpperCase() }), { tx: A });
  assert.deepEqual(resolvePqReceiptTx({ tx_hash: A }), { tx: A });
  assert.deepEqual(resolvePqReceiptTx({ payment_tx: A, tx: A }), { tx: A });
});

test('resolvePqReceiptTx: no argument at all is the documented latest case', () => {
  assert.deepEqual(resolvePqReceiptTx({}), { tx: null });
});

test('resolvePqReceiptTx: unknown, conflicting or malformed arguments are errors', () => {
  assert.match(resolvePqReceiptTx({ txn: A }).error, /unknown argument/);
  assert.match(resolvePqReceiptTx({ payment_tx: A, foo: 1 }).error, /unknown argument/);
  assert.match(resolvePqReceiptTx({ tx: A, payment_tx: B }).error, /conflicting/);
  assert.match(resolvePqReceiptTx({ tx: 'abc' }).error, /64-hex/);
  assert.match(resolvePqReceiptTx({ tx: '' }).error, /64-hex/);
});

test('MCP verify_pq_receipt: an unknown argument returns isError and never fetches the latest receipt', async () => {
  const calls = [];
  const fetchImpl = async (url) => { calls.push(String(url)); return new Response(JSON.stringify({ items: [{ tx: B }] }), { status: 200, headers: { 'content-type': 'application/json' } }); };
  const r = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'verify_pq_receipt', arguments: { transaction: A } } }, { fetchImpl });
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /unknown argument/);
  assert.equal(calls.length, 0, 'no request was made');
});

test('MCP verify_pq_receipt: tx alias asks for that tx, not the latest', async () => {
  const calls = [];
  const fetchImpl = async (url) => { calls.push(String(url)); return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } }); };
  await callTool('verify_pq_receipt', { tx: A }, { fetchImpl }).catch(() => {});
  assert.ok(calls.some((u) => u.includes(`/api/pq/receipt/${A}`)), calls.join('\n'));
  assert.ok(!calls.some((u) => u.endsWith('/api/pq/receipts')), 'the latest-receipt list was not used');
});
