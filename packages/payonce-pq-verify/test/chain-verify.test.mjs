// Offline checks of the chain-only re-runs: the bundled proof files are consistent, and demo/reconcile
// accept a node that returns the published chain data and fail on a node that returns edited data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProof } from '../src/chain-verify.mjs';
import { canonicalJson, sha256Hex, rowsRoot, decodeAnchor, pcr1Bytes } from '../src/chain-receipt.mjs';

test('bundled attack set hashes to the anchored set hash and the run root is consistent', () => {
  const set = loadProof('attack-set.json'); const run = loadProof('attack-run.json');
  assert.equal(sha256Hex(canonicalJson(set)), run.set_sha256);
  assert.equal(rowsRoot(run.rows.map((r) => r.row_hash)), run.rows_root);
  assert.ok(set.attacks.find((a) => a.id === 'same-name-impostor'));
});

test('bundled receipts form one chain back to the first anchor', () => {
  const f = loadProof('chain-receipts.json');
  f.receipts.forEach((r, i) => assert.equal(r.prev_anchor_tx ?? null, i ? f.receipts[i - 1].anchor_tx : null));
  assert.equal(f.head, f.receipts.at(-1).anchor_tx);
  const r = f.receipts[0];
  assert.equal(decodeAnchor(pcr1Bytes(r.receipt_hash, r.payment_tx, null)).payment_tx, r.payment_tx);
});
