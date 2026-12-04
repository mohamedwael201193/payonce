// Generates test/cpqr-mandate.vector.json: deterministic CPQR-1 v1.1 parameters produced by the JS signer,
// replayed byte for byte against the real contract by contracts/cpqr_1_1/tests/vector.rs (network id [0x7e;32]).
// (The frozen cpqr-mandate-13229.vector.json pins the superseded interim module.)
// Test-only keys (derived from public labels). Run: node test/gen-mandate-vector.mjs
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { keygen, accountFromBytes } from '../src/cpqr.mjs';
import * as M from '../src/cpqr-mandate.mjs';

const lab = (s) => createHash('sha256').update(s).digest();
const k = (name, h) => keygen({ height: h, skSeed: lab(`vector sk ${name}`), seed: lab(`vector pk ${name}`) }).secret;
const acc = (n) => accountFromBytes(Buffer.alloc(32, n));
const keyring = { format: 'CPQR-1.1-keyring', current: k('current', 3), next: k('next', 3), after: k('after', 3), history: [] };
const contract = '<2,0>';
const network = '7e'.repeat(32);
const owner = acc(2);
const reg = M.signRegister({ keyring, network, contract, owner, recoveryDelayMs: 3_600_000 });
const terms = { agent: acc(10), agentToken: 2001n, maxTotalMicro: 5000n, capMicro: 2000n, expiryMs: 2_000_000_000_000n, allow: [[acc(3), acc(4)]] };
const mldsaHash = createHash('sha256').update('vector ml-dsa signature').digest('hex');
const mandate = M.signMandate({ keyring, network, contract, owner, terms, mldsaHash });
const intent = M.encodeIntent({ mandateId: 0, nonce: 0, rail: M.RAIL.ccd, seller: acc(3), payee: acc(4), amountMicro: 1500n, reference: 'ab'.repeat(32) }).toString('hex');
const revoke = M.signRevoke({ keyring, network, contract, owner, mandateId: 0 });
const release = M.signRelease({ keyring, network, contract, owner, lockId: 0n, seller: acc(3), payee: acc(4), amountMicro: 100n, payableRef: '52'.repeat(32) });
const rotate = M.signRotate({ keyring, network, contract, owner });
const out = {
  note: 'CPQR-1 v1.1 cross-implementation vector (test-only keys). Contract <2,0> on test network [0x7e;32] in the test chain; accounts are [n;32].',
  contract, network, owner_byte: 2, register_hex: reg.param_hex, next_commit: reg.next_commit,
  mandate_hex: mandate.param_hex, mandate_core: mandate.core, mandate_digest: mandate.digest, mldsa_hash: mldsaHash,
  intent_hex: intent, revoke_hex: revoke.param_hex, release_hex: release.param_hex, release_digest: release.digest, rotate_hex: rotate.param_hex,
  current_root: keyring.current.root, next_root: keyring.next.root,
};
fs.writeFileSync(new URL('./cpqr-mandate.vector.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log('wrote cpqr-mandate.vector.json');
