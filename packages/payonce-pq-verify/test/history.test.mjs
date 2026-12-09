import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { leafHash, treeRoot, inclusionPath, consistencyProof, verifyInclusion, verifyConsistency, statementOf, rootAnchorHex, parseRootAnchor, HISTORY_PINS, entryHash } from '../src/history.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');
test('history: RFC 6962 proofs verify and reject edits', () => {
  const leaves = Array.from({ length: 23 }, (_, i) => leafHash(sha(`e${i}`)));
  for (const n of [1, 2, 7, 8, 9, 23]) {
    const root = treeRoot(leaves, n);
    for (let m = 0; m < n; m++) assert.ok(verifyInclusion({ leaf: leaves[m].toString('hex'), index: m, size: n, path: inclusionPath(leaves, m, n), root }));
    for (let m = 1; m < n; m++) assert.ok(verifyConsistency({ m, n, rootM: treeRoot(leaves, m), rootN: root, proof: consistencyProof(leaves, m, n) }));
  }
  const edited = leafHash(sha('e3x')).toString('hex');
  assert.equal(verifyInclusion({ leaf: edited, index: 3, size: 23, path: inclusionPath(leaves, 3, 23), root: treeRoot(leaves, 23) }), false);
});
test('history: statement, anchor bytes, pins', () => {
  const r = { n: 1, tree_size: 26951, merkle_root: '9022f2ae46b71049f2ac588c3b4fb907207b399a95264d6776b65689fbf262cd', prev_root_sha256: '0'.repeat(64), checkpoint: { height: '51870389', block_hash: 'bd2e7fb889847bff45b56d4a0d2badb9b1ac00e8ce715ba05999436b13f9e04d' }, issued_at: '2026-12-09T07:06:26.283Z' };
  const st = statementOf(r);
  assert.equal(sha(st), 'c68ab6988c8e8e9006da6116c43a4b8b2eaf1a6cd9f97c3d8d74683e039c5640');
  assert.equal(rootAnchorHex({ ...r, statement_sha256: sha(st) }), '50564f4852310000000100000000000069479022f2ae46b71049f2ac588c3b4fb907207b399a95264d6776b65689fbf262cdc68ab6988c8e8e9006da6116c43a4b8b2eaf1a6cd9f97c3d8d74683e039c5640');
  assert.equal(parseRootAnchor(rootAnchorHex({ ...r, statement_sha256: sha(st) })).tree_size, 26951);
  assert.match(HISTORY_PINS.slh_dsa_sha2_192s, /^[0-9a-f]{64}$/);
  assert.equal(entryHash(1, '0'.repeat(64), { b: 1, a: 2 }), sha(`PVOPL1|1|${'0'.repeat(64)}|{"a":2,"b":1}`));
});
