import test from 'node:test';
import assert from 'node:assert/strict';
import { createPreview, PreviewError } from '../src/preview.mjs';

const SELLER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const PAYEE = '4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin';
const PAYER = '3ARQvcVD68vDEkHLcNjfec3G7GVtAPMTqZ3uhcy33PLya2uExr';

// Fake node: invokeContract answers per entrypoint; view reads (no invoker effects) are not used here.
function fakeClient(outcomes) {
  const calls = [];
  return {
    calls,
    async invokeContract(req) {
      const ep = String(req.method.value ?? req.method).split('.').pop();
      calls.push({ ep, invoker: req.invoker?.address ?? null });
      const o = outcomes[ep];
      if (ep.startsWith('get_')) { if (outcomes.view instanceof Error) throw outcomes.view; return { tag: 'success', returnValue: new Uint8Array(0) }; }
      if (o instanceof Error) throw o;
      if (o === 'success') return { tag: 'success' };
      if (typeof o === 'number') return { tag: 'failure', reason: { tag: 'RejectedReceive', rejectReason: o } };
      return { tag: 'failure', reason: { tag: 'InvalidEntrypoint' } };
    },
  };
}

function mk(outcomes, verdict = 'MATCH') {
  const client = fakeClient(outcomes);
  const p = createPreview({
    client: () => client, seller: SELLER, token: 1476, now: () => Date.parse('2026-12-03T23:30:00Z'),
    check: async () => ({ verdict, payable: verdict === 'MATCH', evidence_hash: 'ab'.repeat(32) }),
  });
  return { p, client };
}

test('preview: MATCH and dry runs would succeed -> decision depends on acknowledgment', async () => {
  const { p } = mk({ register_payable: 'success', acknowledge_payee: 'success' });
  const r = await p.preview({ payee: PAYEE, legal_name: 'Nour Design Studio', payer: PAYER });
  assert.equal(r.preview, true);
  assert.equal(r.nothing_signed, true);
  assert.equal(r.nothing_sent, true);
  assert.equal(r.verdict, 'MATCH');
  assert.deepEqual(r.contract.dry_runs.map((s) => [s.step, s.outcome]), [['invoice', 'would_succeed'], ['ack', 'would_succeed']]);
  assert.ok(['pay_after_acknowledgment', 'pay'].includes(r.decision));
});

test('preview: NO_MATCH -> do_not_pay regardless of dry runs', async () => {
  const { p } = mk({ register_payable: 'success', acknowledge_payee: -36 }, 'NO_MATCH');
  const r = await p.preview({ payee: PAYEE, legal_name: 'Wrong Co', payer: PAYER });
  assert.equal(r.decision, 'do_not_pay');
  const ack = r.contract.dry_runs.find((s) => s.step === 'ack');
  assert.equal(ack.outcome, 'would_refuse');
  assert.equal(ack.reject, '-36 VerdictNotPayable');
});

test('preview: MATCH but the book would refuse the invoice -> do_not_pay with the code', async () => {
  const { p } = mk({ register_payable: -28, acknowledge_payee: 'success' });
  const r = await p.preview({ payee: PAYEE, legal_name: 'Nour Design Studio', payer: PAYER });
  assert.equal(r.decision, 'do_not_pay');
  assert.match(r.why, /-28 PayeeNotBound/);
});

test('preview: a node that does not answer is "no_answer", never a refusal', async () => {
  const { p } = mk({ register_payable: new Error('Received HTTP status code 429'), acknowledge_payee: new Error('14 UNAVAILABLE') });
  const r = await p.preview({ payee: PAYEE, legal_name: 'Nour Design Studio', payer: PAYER });
  for (const s of r.contract.dry_runs) { assert.equal(s.outcome, 'no_answer'); assert.equal(s.reject, null); }
  assert.notEqual(r.decision, 'do_not_pay');
});

test('preview: bad input is a 400, and delivery_hash must be 64 hex', async () => {
  const { p } = mk({});
  await assert.rejects(p.preview({ payee: 'nope', legal_name: 'x' }), (e) => e instanceof PreviewError && e.status === 400);
  await assert.rejects(p.preview({ payee: PAYEE, legal_name: '' }), (e) => e.code === 'bad_name');
  await assert.rejects(p.preview({ payee: PAYEE, legal_name: 'x', delivery_hash: 'zz' }), (e) => e.code === 'bad_delivery_hash');
  const r = await p.preview({ payee: PAYEE, legal_name: 'x', delivery_hash: 'CD'.repeat(32) });
  assert.equal(r.delivery_hash, 'cd'.repeat(32));
});

test('preview: MATCH but the node did not answer the dry run -> retry, never do_not_pay', async () => {
  const { p } = mk({ register_payable: new Error('Received HTTP status code 429'), acknowledge_payee: new Error('14 UNAVAILABLE') });
  const r = await p.preview({ payee: PAYEE, legal_name: 'Nour Design Studio', payer: PAYER });
  assert.equal(r.decision, 'retry');
});

test('preview: another seller skips the invoice dry run (our agent token is not theirs) instead of showing -10', async () => {
  const { p, client } = mk({ register_payable: -10, acknowledge_payee: 'success' });
  const r = await p.preview({ payee: PAYEE, legal_name: 'Nour Design Studio', payer: PAYER, seller: PAYEE });
  const inv = r.contract.dry_runs.find((s) => s.step === 'invoice');
  assert.equal(inv.outcome, 'skipped');
  assert.notEqual(r.decision, 'retry');
  assert.ok(!client.calls.some((c) => c.ep === 'register_payable'));
});
