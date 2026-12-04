import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { badgeKind, badgeSvg, BADGE_WORD } from '../src/badge-svg.mjs';

describe('badge svg', () => {
  it('Match is the only green fill', () => {
    const green = '#e8f6ee';
    assert.match(badgeSvg('MATCH'), new RegExp(green));
    for (const k of ['CLOSE_MATCH', 'NO_MATCH', 'UNVERIFIED', 'NOT_BOUND', 'PROVEN', 'UNPROVEN']) {
      assert.doesNotMatch(badgeSvg(k), new RegExp(green));
      assert.match(badgeSvg(k), new RegExp(BADGE_WORD[k]));
    }
  });
  it('without a verdict, a proven name is not called Match', () => {
    assert.equal(badgeKind({ verdict: 'MATCH', payable: true }), 'MATCH');
    assert.equal(badgeKind({ verdict: 'MATCH', payable: false }), 'NOT_BOUND');
    assert.equal(badgeKind({ verified: true, named: true }), 'PROVEN');
    assert.equal(badgeKind({ verdict: 'UNVERIFIED' }), 'UNVERIFIED');
    assert.doesNotMatch(badgeSvg('PROVEN'), /Match/);
  });
  it('the accessible name is a statement, not a question', () => {
    const svg = badgeSvg('MATCH');
    assert.match(svg, /The receiving account belongs to the name on the invoice\./);
    assert.doesNotMatch(svg, /invoice\?/);
    assert.match(badgeSvg('CLOSE_MATCH'), /close to the verified name, not the same\./);
  });
});

it('R15b: a named stand-in (no check name) is the neutral "Stand-in name" badge, never green', async () => {
  const { badgeKind, badgeSvg } = await import('../src/badge-svg.mjs');
  assert.equal(badgeKind({ named: true, standin: true }), 'STANDIN');
  const svg = badgeSvg('STANDIN');
  assert.match(svg, /Testnet name record/); assert.doesNotMatch(svg, /stand-in/i); assert.doesNotMatch(svg, /#0e7a4c/);
});
