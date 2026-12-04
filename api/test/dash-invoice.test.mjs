import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { getPaidInvoiceText, redirectInvoiceText, payLinkInvoiceText } from '../src/dash-invoice.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');

test('seller-flow invoice preimages stay byte-stable', () => {
  assert.equal(
    getPaidInvoiceText({ job_id: 'j1', name: 'Acme', reference: 'r1' }),
    'payonce dashboard invoice j1 Acme r1',
  );
  assert.equal(redirectInvoiceText({ job_id: 'j1', to: 'addr' }), 'payonce dashboard redirect j1 addr');
  const t = payLinkInvoiceText({
    payee: 'PAYEE', payer: 'PAYER', amount: 1000000n, asset: 'CCD', payableId: 99,
  });
  assert.equal(t, 'payonce dashboard pay link PAYEE PAYER 1000000 CCD 99');
});

test('the live wallet pay-link invoice for 187742641995 still hashes to the on-chain doc_hash', () => {
  const text = payLinkInvoiceText({
    payee: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB',
    payer: '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue',
    amount: 1000000,
    asset: 'CCD',
    payableId: 187742641995,
  });
  assert.equal(sha(text), '091bdffe04d4546b81feae8078c906c316c7c31d937d5b54835bde6a2c6ac9c7');
});
