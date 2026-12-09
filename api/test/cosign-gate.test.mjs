import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registryGate } from '../src/cosign-gate.mjs';

const PAYER = '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs';
const SELLER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const BH = 'ab'.repeat(32);
const agent = (over = {}) => ({ token_id: 1488, registry: '<12802,0>', finalized_block: BH, on_chain: { owner_account: PAYER, status: 'Active' }, agent_wallet: PAYER, badge_valid: true, card_sha256: 'cd'.repeat(32), on_chain_metadata_hash: 'cd'.repeat(32), card_match: true, checks: [{ n: 1, status: 'ok' }, { n: 2, status: 'ok' }, { n: 3, status: 'ok' }], ...over });
const payable = { seller: SELLER, payable_id: '10650', payee: SELLER, agent_token: '1476', amount: 30000n };
const vop = { check: async () => ({ verdict: 'MATCH', payable: true, evidence_hash: 'ee'.repeat(32) }), identityFor: async () => ({ name: 'PayOnce Labs' }) };
const badgeOf = (payerOver = {}, sellerOver = {}) => async (o) => (String(o.agent) === '1476' ? { ...agent({ token_id: 1476, on_chain: { owner_account: SELLER, status: 'Active' }, agent_wallet: null }), ...sellerOver } : agent(payerOver));

test('approves only when every registry read passes, and records what it read', async () => {
  const g = await registryGate({ payer: PAYER, payable, vop, badge: badgeOf(), book: '<13173,0>' });
  assert.equal(g.ok, true);
  assert.equal(g.reads.payer_agent.block_hash, BH);
  assert.equal(g.reads.payer_agent.token_id, 1488);
  assert.equal(g.reads.registry, '<12802,0>');
  assert.equal(g.reads.payee_verdict.verdict, 'MATCH');
  assert.match(g.reads.reads_sha256, /^[0-9a-f]{64}$/);
  assert.ok(g.checks.every((c) => c.ok));
});

test('a revoked payer agent is refused', async () => {
  const g = await registryGate({ payer: PAYER, payer_agent: '44', payable, vop, badge: badgeOf({ token_id: 44, on_chain: { owner_account: PAYER, status: 'Revoked' }, badge_valid: false }) });
  assert.equal(g.ok, false); assert.equal(g.code, 'agent_revoked');
});

test('a stale card, a foreign agentWallet or a non-Match payee is refused', async () => {
  assert.equal((await registryGate({ payer: PAYER, payable, vop, badge: badgeOf({ checks: [{ n: 1, status: 'ok' }, { n: 2, status: 'ok' }, { n: 3, status: 'fail' }] }) })).code, 'agent_card_stale');
  assert.equal((await registryGate({ payer: PAYER, payable, vop, badge: badgeOf({ agent_wallet: SELLER }) })).code, 'agent_wallet_mismatch');
  assert.equal((await registryGate({ payer: PAYER, payable, vop, badge: badgeOf({ agent_wallet: null }), walletOf: async () => PAYER })).ok, true);
  assert.equal((await registryGate({ payer: PAYER, payable, vop, badge: badgeOf({ agent_wallet: null }), walletOf: async () => null })).code, 'registry_unavailable');
  assert.equal((await registryGate({ payer: PAYER, payable, vop: { ...vop, check: async () => ({ verdict: 'CLOSE_MATCH', payable: false }) }, badge: badgeOf() })).code, 'payee_not_match');
  assert.equal((await registryGate({ payer: PAYER, payable, vop, badge: badgeOf({}, { badge_valid: false }) })).code, 'seller_badge_invalid');
});

test('a registry read that did not complete is "registry_unavailable", a revoked agent stays "agent_revoked"', async () => {
  const busyBadge = async (o) => ({ token_id: Number(o.agent) || 1488, checks: [{ n: 1, status: 'not_run' }], on_chain: null, badge_valid: null });
  assert.equal((await registryGate({ payer: PAYER, payer_agent: '1488', payable, vop, badge: busyBadge })).code, 'registry_unavailable');
  assert.equal((await registryGate({ payer: PAYER, payer_agent: '1488', payable: null, vop, badge: badgeOf() })).code, 'registry_unavailable');
  const g = await registryGate({ payer: PAYER, payer_agent: '44', payable: null, vop, badge: badgeOf({ token_id: 44, on_chain: { owner_account: PAYER, status: 'Revoked' }, badge_valid: false }) });
  assert.equal(g.code, 'agent_revoked');
});
