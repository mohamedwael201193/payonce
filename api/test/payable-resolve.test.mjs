import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  knownBooks, parseBookParam, bookFromTxSummary, v3ToView, resolvePayableOrNull, missingPayableMessage, paymentTxMatches,
} from '../src/payable-resolve.mjs';

const SELLER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const PID = 187742641995;

describe('payable-resolve', () => {
  it('lists the v2 registry and both v3 books', () => {
    const labels = knownBooks().map((b) => b.label);
    assert.ok(labels.includes('<13150,0>'));
    assert.ok(labels.includes('<13172,0>'));
    assert.ok(labels.includes('<13173,0>'));
  });

  it('parses book query values', () => {
    assert.deepEqual(parseBookParam('<13173,0>'), { index: 13173n, subindex: 0n });
    assert.deepEqual(parseBookParam('13173'), { index: 13173n, subindex: 0n });
    assert.equal(parseBookParam('nope'), null);
  });

  it('reads the book from a pay_ccd Updated event', () => {
    const b = bookFromTxSummary({
      summary: { events: [{ tag: 'Updated', address: { index: 13173, subindex: 0 }, receiveName: 'payable_registry_v3.pay_ccd' }] },
    });
    assert.equal(String(b.index), '13173');
    assert.equal(b.name, 'payable_registry_v3');
  });

  it('maps a v3 paid row onto the facts view, including the payment hash', () => {
    const view = v3ToView({
      seller: SELLER, payable_id: String(PID), payee: SELLER, amount: '1000000', asset: 'CCD',
      due_ms: 1_800_000_000_000, doc_hash: 'ab'.repeat(32), agent_token: '1476',
      expected_payer: null, legal_ref: null, payee_version: 1,
      status: { tag: 'Paid', payer: '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs', reservation_expires_ms: null, paid_at_ms: 1_764_000_000_000, tx_hash: '720f15ac0581568873e9ceaaa2f21e329bd9ad7ae72dd3bdbe126acea74d1b46' },
    }, { index: 13173n, subindex: 0n, name: 'payable_registry_v3' });
    assert.equal(view.status, 'Paid');
    assert.equal(view.id, PID);
    assert.equal(view.book, '<13173,0>');
    assert.equal(view.registry_name, 'payable_registry_v3');
    assert.equal(view.record.txHash, '720f15ac0581568873e9ceaaa2f21e329bd9ad7ae72dd3bdbe126acea74d1b46');
  });

  it('finds a payable on the demo book after a miss on v2 and the live v3 book', async () => {
    const paid = {
      seller: SELLER, payable_id: String(PID), payee: SELLER, amount: '1000000', asset: 'CCD',
      due_ms: Date.now() + 86400_000, doc_hash: 'cd'.repeat(32), agent_token: '1476',
      status: { tag: 'Paid', payer: '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs', paid_at_ms: Date.now(), tx_hash: 'aa'.repeat(32) },
    };
    const tried = [];
    const view = await resolvePayableOrNull(null, SELLER, PID, {}, {
      getV2: async () => { tried.push('v2'); return null; },
      getV3: async (_c, _s, _id, book) => {
        tried.push(book.label);
        return String(book.index) === '13173' ? v3ToView(paid, book) : null;
      },
    });
    assert.equal(view?.book, '<13173,0>');
    assert.equal(view?.status, 'Paid');
    assert.deepEqual(tried, ['v2', '<13172,0>', '<13173,0>']);
  });

  it('prefers the book named by a payment transaction', async () => {
    const paid = {
      seller: SELLER, payable_id: String(PID), payee: SELLER, amount: '1000000', asset: 'CCD',
      due_ms: Date.now(), doc_hash: 'ee'.repeat(32), agent_token: '1476',
      status: { tag: 'Paid', payer: SELLER, paid_at_ms: Date.now(), tx_hash: 'bb'.repeat(32) },
    };
    const order = [];
    const view = await resolvePayableOrNull(null, SELLER, PID, { tx: 'cc'.repeat(32) }, {
      getV2: async () => { order.push('v2'); return null; },
      getV3: async (_c, _s, _id, book) => {
        order.push(book.label);
        return String(book.index) === '13173' ? v3ToView(paid, book) : null;
      },
      readTx: async () => ({ summary: { events: [{ tag: 'Updated', address: { index: 13173, subindex: 0 }, receiveName: 'payable_registry_v3.pay_ccd' }] } }),
    });
    assert.equal(view?.book, '<13173,0>');
    assert.equal(order[0], '<13173,0>');
  });

  it('names every known book in the missing-payable message', () => {
    const msg = missingPayableMessage(PID);
    assert.match(msg, /187742641995/);
    assert.match(msg, /13150/);
    assert.match(msg, /13173/);
    assert.doesNotMatch(msg, /only the test registry/);
  });


  it('accepts a pay_ccd transaction whose log names this payable on its book', () => {
    const view = {
      id: PID, seller: SELLER, payee: SELLER, amount: '1000000',
      book_index: '13173', book_subindex: '0', asset: 'CCD',
    };
    const le = Buffer.alloc(8); le.writeBigUInt64LE(BigInt(PID));
    const ev = Buffer.concat([Buffer.from([6]), Buffer.alloc(20), le]).toString('hex');
    const ok = paymentTxMatches({
      summary: { events: [
        { tag: 'Updated', address: { index: 13173, subindex: 0 }, receiveName: 'payable_registry_v3.pay_ccd', events: [ev] },
        { tag: 'Transferred', amount: '1000000', to: SELLER },
      ] },
    }, view);
    const wrong = paymentTxMatches({
      summary: { events: [
        { tag: 'Updated', address: { index: 13150, subindex: 0 }, receiveName: 'payable_registry_v2.pay_ccd', events: [ev] },
        { tag: 'Transferred', amount: '1000000', to: SELLER },
      ] },
    }, view);
    assert.equal(ok, true);
    assert.equal(wrong, false);
  });

  it('does not treat a failed node read as a missing payable', async () => {
    await assert.rejects(
      () => resolvePayableOrNull(null, SELLER, 1, {}, {
        getV2: async () => { throw new Error('Too Many Requests'); },
        getV3: async () => null,
      }),
      /Too Many Requests/,
    );
  });
});
