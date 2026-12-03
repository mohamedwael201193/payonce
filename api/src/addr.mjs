// Concordium account address: base58check of version byte 0x01 + 32 bytes, 4-byte double-SHA-256 checksum.
// A shape-only regex let mistyped addresses through to the node, which answered "Invalid checksum" as a 502.
import { createHash } from 'node:crypto';

const ALPHA = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const SHAPE = /^[1-9A-HJ-NP-Za-km-z]{50}$/;

function b58decode(s) {
  let n = 0n;
  for (const ch of s) { const i = ALPHA.indexOf(ch); if (i < 0) return null; n = n * 58n + BigInt(i); }
  let hex = n.toString(16); if (hex.length % 2) hex = `0${hex}`;
  const body = Buffer.from(hex, 'hex');
  let zeros = 0; while (zeros < s.length && s[zeros] === '1') zeros++;
  return Buffer.concat([Buffer.alloc(zeros), body]);
}

/** True only for a well-formed Concordium account address with a valid checksum. */
export function isAccountAddress(a) {
  const s = String(a ?? '');
  if (!SHAPE.test(s)) return false;
  const raw = b58decode(s);
  if (!raw || raw.length !== 37 || raw[0] !== 1) return false;
  const sum = createHash('sha256').update(createHash('sha256').update(raw.subarray(0, 33)).digest()).digest();
  return sum.subarray(0, 4).equals(raw.subarray(33));
}

/** Drop-in for the old `ADDR` regex objects: `ADDR.test(x)`. */
export const ADDR = { test: isAccountAddress };
export const NOT_AN_ADDRESS = 'Not a valid Concordium address. Check it for a typo: the last characters are a checksum.';
