import test from 'node:test';
import assert from 'node:assert/strict';
import { withNextStep } from '../src/next-step.mjs';

const P = '4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin';
test('next_step only on UNVERIFIED and Not bound answers, worded 0 CCD for the payee (sponsored)', () => {
  const u = withNextStep({ verdict: 'UNVERIFIED', payable: false, subject: { payee: P } }, { payee: P });
  assert.equal(u.next_step.cost, '0 CCD for the payee (sponsored)'); assert.match(u.next_step.url, /\/claim\?payee=4ged/); assert.match(u.next_step.text, /Test IDP \(Business\)/);
  assert.ok(withNextStep({ verdict: 'MATCH', payable: false }, {}).next_step);
  for (const v of ['NO_MATCH', 'CLOSE_MATCH']) assert.equal(withNextStep({ verdict: v, payable: false }, {}).next_step, undefined);
  assert.equal(withNextStep({ verdict: 'MATCH', payable: true }, {}).next_step, undefined);
  assert.equal(withNextStep({ verdict: 'UNVERIFIED' }, { network: 'mainnet' }).next_step, undefined);
});
