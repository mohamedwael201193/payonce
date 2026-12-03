#!/usr/bin/env node
// Keyless re-check of a PVOXB1 cross-chain payee binding. No account, nothing sent.
//   node api/scripts/verify-xchain.mjs <concordium account> <evm|solana> [--api URL]
// Checks: (1) the statement names the account and the foreign address; (2) the foreign key's signature (EVM EIP-191 or
// Solana ed25519) verifies offline; (3) the statement hash is anchored on Concordium (wallet-proxy submissionStatus,
// registerData PVOXB1 || sha256(statement)). The Concordium wallet signature needs the account's keys from a node and
// was verified by the server at bind time; the anchor shows the statement existed at that block.
import { createHash } from 'node:crypto';
import { verifyForeign, xbindAnchorHex } from '../src/xchain-bind.mjs';
const [account, chain] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const api = (process.argv.find((a) => a.startsWith('--api='))?.slice(6)) ?? 'https://payonce-api-n98a.onrender.com';
if (!account || !['evm', 'solana'].includes(chain)) { console.error('usage: verify-xchain.mjs <account> <evm|solana>'); process.exit(2); }
const j = async (u) => { const r = await fetch(u); return { status: r.status, body: await r.json().catch(() => null) }; };
const { status, body: b } = await j(`${api}/api/xchain/payee/${account}`);
const cur = b?.addresses?.[chain]; if (status !== 200 || !cur) { console.log(`NOT BOUND: ${account} has no ${chain} address`); process.exit(1); }
const raw = await j(`${api}/api/xchain/bind-record/${account}/${chain}`);
const rows = []; const ok = (x, label, d) => { rows.push(x); console.log(`${x ? 'PASS' : 'FAIL'}  ${label}${d ? `  [${d}]` : ''}`); };
const bd = raw.body;
ok(!!bd, 'public binding record fetched', bd?.address);
if (bd) {
  ok(createHash('sha256').update(bd.statement).digest('hex') === bd.statement_sha256 && bd.statement.includes(`account: ${account}`) && bd.statement.includes(`address: ${bd.address}`), 'statement names this account and this foreign address');
  ok(verifyForeign(chain, bd.address, bd.statement, bd.foreign_signature), `${chain === 'evm' ? 'EVM EIP-191' : 'Solana ed25519'} signature verifies for ${bd.address} (offline)`);
  const wp = process.env.WALLET_PROXY ?? 'https://wallet-proxy.testnet.concordium.com';
  const { body: s } = await j(`${wp}/v0/submissionStatus/${bd.anchor?.tx_hash}`);
  ok(s?.status === 'finalized' && s?.outcome === 'success' && String(s?.registeredData).toLowerCase() === xbindAnchorHex(bd.statement), 'statement hash is anchored on Concordium (registerData PVOXB1)', bd.anchor?.tx_hash);
}
console.log(rows.every(Boolean) ? `\nCROSS-CHAIN BINDING OK (${rows.filter(Boolean).length}/${rows.length}): ${account} <-> ${chain} ${bd?.address}` : '\nFAILED');
process.exit(rows.every(Boolean) ? 0 : 1);
