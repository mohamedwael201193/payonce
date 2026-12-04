import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientIp } from '../src/client-ip.mjs';

const req = (headers, peer = '10.0.0.5') => ({ headers, socket: { remoteAddress: peer } });

test('a caller-chosen X-Forwarded-For never picks the rate-limit key when Cloudflare names the client', () => {
  assert.equal(clientIp(req({ 'cf-connecting-ip': '198.51.100.9', 'x-forwarded-for': '203.0.113.77, 198.51.100.9, 10.1.1.1' })), '198.51.100.9');
  assert.equal(clientIp(req({ 'cf-connecting-ip': '198.51.100.9', 'x-forwarded-for': '1.2.3.4' })), '198.51.100.9');
});

test('rotating a spoofed X-Forwarded-For does not rotate the key', () => {
  const keys = new Set(['203.0.113.1', '203.0.113.2', '203.0.113.3'].map((x) => clientIp(req({ 'cf-connecting-ip': '198.51.100.9', 'x-forwarded-for': `${x}, 198.51.100.9` }))));
  assert.deepEqual([...keys], ['198.51.100.9']);
});

test('without Cloudflare the rightmost hop is used, never the leftmost', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': '203.0.113.77, 198.51.100.9' })), '198.51.100.9');
});

test('in-process loopback calls keep the original caller key (agent runner, open-seller agent)', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': 'agent-run-198.51.100.9' }, '127.0.0.1')), 'agent-run-198.51.100.9');
  assert.equal(clientIp(req({ 'x-forwarded-for': 'payonce-open-agent' }, '::ffff:127.0.0.1')), 'payonce-open-agent');
  // a loopback peer with a Cloudflare header is public traffic: Cloudflare wins
  assert.equal(clientIp(req({ 'x-forwarded-for': 'spoof', 'cf-connecting-ip': '198.51.100.9' }, '127.0.0.1')), '198.51.100.9');
});

test('no headers: the socket peer', () => {
  assert.equal(clientIp(req({}, '10.9.8.7')), '10.9.8.7');
  assert.equal(clientIp({ headers: {} }), 'unknown');
});
