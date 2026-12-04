// V&A consent anchor for a Close match: only a wallet-signed Close-match approval can be anchored, the consent
// text is deterministic and names the approval, payer, payee, invoice name, amount and evidence hash, and an
// existing anchor is returned instead of sending again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createApprovalConsent, closeMatchConsentText, ApprovalConsentError } from '../src/approval-consent.mjs';

const ID = 'abcdef0123456789abcdef01';
const approval = {
  approval_id: ID, approved: true, state: 'approved', verdict: 'CLOSE_MATCH',
  payer: '3ARQvcVD68vDEkHLcNjfec3G7GVtAPMTqZ3uhcy33PLya2uExr', payee: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB',
  name: 'PayOnce Lab', amount_micro: '1000', evidence_hash: 'ee11', invoice_hash: '1a2b', approval_hash: 'aa77', approved_at: '2026-12-04T00:00:00Z',
};

function harness(a = approval, kvStore = new Map()) {
  const calls = { vra: 0, vaa: 0 };
  const svc = createApprovalConsent({
    kv: { get: async (ns, k) => kvStore.get(`${ns}:${k}`) ?? null, put: async (ns, k, v) => { kvStore.set(`${ns}:${k}`, v); } },
    approvals: { get: async (id) => { if (id !== ID) { const e = new Error('Unknown approval id.'); e.status = 404; throw e; } return a; } },
    budget: async () => ({ allowed: true }),
    anchorVra: async (record) => { calls.vra++; return { ...record, vraTx: 'f1'.repeat(32), requestJson: {} }; },
    approveHeadless: async (record) => { calls.vaa++; return { record: { ...record, vaaTx: 'f2'.repeat(32) }, vaaTx: 'f2'.repeat(32), nodeVerified: true }; },
  });
  return { svc, calls, kvStore };
}

test('consent text names approval, payer, payee, invoice name, amount and evidence hash', () => {
  const t = closeMatchConsentText({ id: ID, ...approval });
  for (const s of [ID, approval.payer, approval.payee, approval.name, '0.001 CCD', approval.evidence_hash, approval.approval_hash]) assert.ok(t.includes(s), s);
});

test('anchors VRA then VAA once, and a second call returns the existing anchor without sending', async () => {
  const { svc, calls } = harness();
  const r = await svc.anchor(ID);
  assert.equal(r.status, 'approved');
  assert.equal(r.vra_tx, 'f1'.repeat(32));
  assert.equal(r.vaa_tx, 'f2'.repeat(32));
  assert.equal(r.node_verified, true);
  assert.equal(r.consent_sha256, createHash('sha256').update(r.consent_text).digest('hex'));
  assert.match(r.vaa_url, /^https:\/\/ccdexplorer\.io\/testnet\/transaction\//);
  const again = await svc.anchor(ID);
  assert.equal(again.already_anchored, true);
  assert.equal(calls.vra, 1);
  assert.equal(calls.vaa, 1);
});

test('refuses an approval that is not signed', async () => {
  const { svc, calls } = harness({ ...approval, approved: false, state: 'requested' });
  await assert.rejects(svc.anchor(ID), (e) => e instanceof ApprovalConsentError && e.status === 409 && e.code === 'not_approved');
  assert.equal(calls.vra, 0);
});

test('refuses an approval that is not a Close match', async () => {
  const { svc } = harness({ ...approval, verdict: 'MATCH' });
  await assert.rejects(svc.anchor(ID), (e) => e.code === 'not_close_match');
});

test('GET reports none before any anchor', async () => {
  const { svc } = harness();
  const r = await svc.get(ID);
  assert.equal(r.status, 'none');
});
