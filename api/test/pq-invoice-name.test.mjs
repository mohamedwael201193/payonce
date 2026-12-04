import test from 'node:test';
import assert from 'node:assert/strict';
import { legalNameFromDocument, resolvePqInvoiceName } from '../src/pq-invoice-name.mjs';

test('legalNameFromDocument reads labelled lines and the v3 demo-run preimage, never invents a name', () => {
  assert.equal(legalNameFromDocument('Legal name: PayOnce Labs\nPayee: 42jaZZ…\n'), 'PayOnce Labs');
  assert.equal(legalNameFromDocument('payonce demo invoice 188 PayOnce Labs 1730000000000'), 'PayOnce Labs');
  assert.equal(legalNameFromDocument('PAYONCE TEST INVOICE — payable 11 (v2 Rail B, EUDemo)\nSeller: 42jaZZ…\nPayee: 4Vtd6Wn…\n'), null);
  assert.equal(legalNameFromDocument(''), null);
});

test('resolvePqInvoiceName prefers an explicit invoice name, then the document, then the card, and never falls back to "invoice payee"', async () => {
  assert.deepEqual(await resolvePqInvoiceName({ name: 'Northwind Office Supplies' }), { name: 'Northwind Office Supplies', source: 'invoice_name' });
  assert.deepEqual(await resolvePqInvoiceName({ name: 'invoice payee', documentText: 'Invoice name: PayOnce Labs\n' }), { name: 'PayOnce Labs', source: 'invoice_document' });
  assert.deepEqual(await resolvePqInvoiceName({ cardName: 'devmo', cardSource: 'payee_proven_name' }), { name: 'devmo', source: 'payee_proven_name' });
  const unnamed = await resolvePqInvoiceName({ name: 'invoice payee', documentText: 'PAYONCE TEST INVOICE — payable 11\n' });
  assert.equal(unnamed.name, null);
  assert.equal(unnamed.source, 'invoice_has_no_legal_name');
  assert.equal(unnamed.allow_unnamed, true);
});
