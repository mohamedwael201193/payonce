import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { handle, TOOLS } from '../bin/payonce-pq-mcp.mjs';
import * as P from '../src/cpqr.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpqr-'));
const OWNER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB', DEVMO = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
const call = async (name, args, opts) => { const r = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, opts); if (r.result.isError) throw new Error(r.result.content[0].text); return r.result.structuredContent; };

test('tools/list exposes the CPQR-1 tools', () => {
  for (const n of ['concordium_pq_keygen', 'concordium_pq_sign_register', 'concordium_pq_sign_release', 'concordium_pq_verify_release', 'concordium_pq_vault_status']) assert.ok(TOOLS.find((t) => t.name === n), n);
});

test('keygen -> register -> sign -> verify (local), one-time keys enforced', async () => {
  const kf = path.join(dir, 'k.json');
  const g = await call('concordium_pq_keygen', { key_file: kf, height: 3 });
  assert.equal(g.public_key.height, 3); assert.equal(fs.statSync(kf).mode & 0o777, 0o600);
  assert.equal(JSON.stringify(g).includes('sk_seed'), false);
  await assert.rejects(call('concordium_pq_keygen', { key_file: kf }), /refusing to overwrite/);
  const reg = await call('concordium_pq_sign_register', { key_file: kf, vault: '<99,0>', owner: OWNER });
  assert.match(reg.param_hex, /^01/);
  const ref = 'ab'.repeat(32);
  const s = await call('concordium_pq_sign_release', { key_file: kf, vault: '<99,0>', owner: OWNER, lock_id: 4, seller: DEVMO, payee: DEVMO, amount_micro_ccd: '10000', payable_ref: ref, check_api: false });
  assert.equal(s.leaf, 1);
  const pub = g.public_key;
  const v = await call('concordium_pq_verify_release', { param_hex: s.param_hex, vault: '<99,0>', owner: OWNER, root: pub.root, seed: pub.seed, height: 3, amount_micro_ccd: '10000', payable_ref: ref });
  assert.equal(v.mode, 'local'); assert.equal(v.ok, true);
  const bad = await call('concordium_pq_verify_release', { param_hex: s.param_hex, vault: '<99,0>', owner: OWNER, root: pub.root, seed: pub.seed, height: 3, amount_micro_ccd: '10001', payable_ref: ref });
  assert.equal(bad.ok, false);
  const s2 = await call('concordium_pq_sign_release', { key_file: kf, vault: '<99,0>', owner: OWNER, lock_id: 4, seller: DEVMO, payee: DEVMO, amount_micro_ccd: '10000', payable_ref: ref, check_api: false });
  assert.equal(s2.leaf, 2);
});

test('sign_release refuses when the on-chain digest or leaf disagrees', async () => {
  const kf = path.join(dir, 'k2.json');
  await call('concordium_pq_keygen', { key_file: kf, height: 2 });
  const fetchImpl = async () => ({ ok: true, json: async () => ({ leaf: 0, contract_digest: '00'.repeat(32) }) });
  await assert.rejects(call('concordium_pq_sign_release', { key_file: kf, owner: OWNER, lock_id: 1, seller: DEVMO, payee: DEVMO, amount_micro_ccd: '1', payable_ref: '00'.repeat(32), check_api: true }, { fetchImpl }), /differs from the contract/);
  assert.equal(P.loadKey(kf).next_leaf, 0, 'no leaf consumed on refusal');
  const fetchLeaf = async () => ({ ok: true, json: async () => ({ leaf: 3, contract_digest: '00'.repeat(32) }) });
  await assert.rejects(call('concordium_pq_sign_release', { key_file: kf, owner: OWNER, lock_id: 1, seller: DEVMO, payee: DEVMO, amount_micro_ccd: '1', payable_ref: '00'.repeat(32) }, { fetchImpl: fetchLeaf }), /refusing to sign/);
});
