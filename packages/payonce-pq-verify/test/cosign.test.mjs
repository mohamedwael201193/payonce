import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { checkCosign } from '../src/cosign.mjs';
import { canonicalJson, entryHash } from '../src/history.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const priv = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.alloc(32, 7)]), format: 'der', type: 'pkcs8' });
const pub = Buffer.from(createPublicKey(priv).export({ format: 'der', type: 'spki' })).subarray(12).toString('hex');
const PAYER = '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs'; const SELLER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const reads0 = { format: 'PVOCR1', registry: '<12802,0>', payer: PAYER, payer_kind: 'agent', payer_agent: { token_id: 1488, block_hash: 'ab'.repeat(32), status: 'Active', owner: PAYER, agent_wallet: PAYER, badge_valid: true, card_sha256: 'cd'.repeat(32), on_chain_metadata_hash: 'cd'.repeat(32) }, seller_agent: { token_id: 1476, status: 'Active', badge_valid: true, block_hash: 'ab'.repeat(32) }, payable: { seller: SELLER, payable_id: '7' }, payee_verdict: { verdict: 'MATCH', payable: true, evidence_hash: 'ee'.repeat(32) }, checks: [{ id: 'payer_active', ok: true }] };
const reads = { ...reads0, reads_sha256: sha(canonicalJson(reads0)) };
const intent = { payer: PAYER, seller: SELLER, payable_id: '7', registry_reads: reads, signed_at: '2026-12-09T00:00:00.000Z' };
const message = `PVOCS1\n${canonicalJson(intent)}`;
const approval = { id: sha(message).slice(0, 32), intent, message, public_key_hex: pub, signature_b64: sign(null, Buffer.from(message), priv).toString('base64'), ledger: { seq: 5 } };
const entry = { kind: 'cosign_approval', approval_sha256: sha(message) };
const ledger_row = { seq: 5, prev: '00'.repeat(32), entry, hash: entryHash(5, '00'.repeat(32), entry) };
const fetchImpl = async () => ({ ok: true, json: async () => ({ approval, ledger_row }) });

test('a co-signer approval with its registry reads and ledger entry verifies; a tampered one fails', async () => {
  const pin = { public_key_hex: pub, key_id: 'test', registry: '<12802,0>' };
  const r = await checkCosign({ api: 'x', ref: '7', pin, fetchImpl, history: false });
  assert.equal(r.ok, true, JSON.stringify(r.rows.filter((x) => !x.ok)));
  const t = await checkCosign({ api: 'x', ref: '7', pin, fetchImpl, history: false, tamper: true });
  assert.equal(t.ok, false);
});
