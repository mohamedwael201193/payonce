import test from 'node:test';
import assert from 'node:assert/strict';
import { foldName, similarity, searchTerms, x402Conformance, controlsOf, wellKnownFile, OUR_AGENTS } from '../src/integration.mjs';

test('look-alike folding catches confusables and legal suffixes', () => {
  assert.equal(foldName('PayOnce Seller'), foldName('Pay0nce  seller'));
  assert.equal(foldName('Acme ApS'), foldName('ACME'));
  assert.equal(similarity('PayOnce Seller', 'PayOnce Seller'), 1);
  assert.ok(similarity('PayOnce Seller', 'PayOnce Se11er') === 1);
  assert.ok(similarity('PayOnce Seller', 'PayOnce Seller 2') >= 0.8);
  assert.ok(similarity('PayOnce Seller', 'Weather Bot') < 0.5);
  assert.deepEqual(searchTerms('PayOnce Seller'), ['PayOnce Seller', 'PayOnceSeller', 'PayOnce', 'Seller']);
});

const doc = { x402Version: 2, error: 'Payment required', resource: { url: 'https://api.test/x?a=1', description: 'd', mimeType: 'application/json' },
  accepts: [{ scheme: 'exact', network: 'ccd:4221332d34e1694168c2a0c0b3fd0f27', amount: '10000', asset: 'CCD', payTo: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB', maxTimeoutSeconds: 300, extra: { feePayer: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB' } }] };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');

test('x402 conformance: a correct 402 passes every check', () => {
  const r = x402Conformance({ status: 402, headerValue: b64(doc), body: doc, requestUrl: 'https://api.test/x?a=1' });
  assert.equal(r.passed, r.total);
});
test('x402 conformance: an asset PayOnce does not settle, a bad network and a missing header fail', () => {
  const bad = { ...doc, accepts: [{ ...doc.accepts[0], asset: 'USDC', network: 'eip155:8453' }] };
  const r = x402Conformance({ status: 402, headerValue: null, body: bad });
  const failed = r.checks.filter((c) => c.status === 'fail').map((c) => c.id);
  assert.ok(failed.includes('payment_required_header'));
  assert.ok(failed.includes('accepts[0].asset'));
  assert.ok(failed.includes('accepts[0].network'));
});

test('three controls: a separate payment wallet is reported as separate', () => {
  const c = controlsOf({ owner: 'A', agent_wallet: 'B', registry: '<12802,0>', cis8: { namespace: 'eip155:1', key_type: 'secp256k1', key_fingerprint: 'ff', registered_owner: 'A', owner_matches: true } });
  assert.equal(c.length, 3);
  assert.equal(c[2].separate_from_owner, true);
  assert.equal(c[1].ok, true);
});

test('discovery files are served from the repo copy; mainnet agent is read-only in the list', () => {
  assert.equal(JSON.parse(wellKnownFile('agent-card.json').body).name.length > 0, true);
  assert.ok(wellKnownFile('llms.txt').body.length > 100);
  assert.equal(wellKnownFile('../secret'), null);
  assert.ok(OUR_AGENTS.find((a) => a.token === 5729 && a.network === 'mainnet'));
});

// M3: the consent anchor is bound to the exact mandate terms.
import { buildConsentRecord, consentGateCheck, consentTermsSha256 } from '../src/consent.mjs';
test('consent: an approval for exact terms passes the gate', () => {
  const view = { id: 77, amount: '2000000', asset: 'CCD', payee: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB', seller: 's' };
  const rec = { ...buildConsentRecord(view), status: 'approved' };
  assert.equal(rec.consentSha256, consentTermsSha256(view));
  assert.equal(consentGateCheck(view, rec), null);
});
test('consent: a replayed approval on changed terms is refused', () => {
  const view = { id: 77, amount: '2000000', asset: 'CCD', payee: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB', seller: 's' };
  const rec = { ...buildConsentRecord(view), status: 'approved' };
  for (const changed of [{ ...view, amount: '3000000' }, { ...view, payee: '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs' }, { ...view, asset: 'EUDemo' }]) {
    const g = consentGateCheck(changed, rec);
    assert.equal(g?.code, 'consent_terms_mismatch');
  }
  const other = { ...view, id: 78 };
  assert.ok(consentGateCheck(other, { ...rec }));
});
