// same-name-fixture.mjs — mint the same-name test fixture on the official CIS-8004 Agent Registry <12802,0> (testnet).
// An agent whose card copies the display name of the PayOnce seller agent #1476, owned by a different account
// (payee 2, 4Vtd6W…, a single-key test account). A badge check alone accepts it; PayOnce does not pay it (the account is not a bound payee).
// Payloads come from the official registry MCP (build_* tools). Every send is dry-run first, sent ONCE, never resubmitted.
// Keys are derived in-process from the service env and never printed. Testnet only.
//   node api/scripts/same-name-fixture.mjs            (mint if needed, then pin the card)
import { ConcordiumHdWallet, buildBasicAccountSigner, AccountAddress, ContractAddress, ReceiveName, Parameter, CcdAmount, Energy, Transaction, TransactionExpiry, Payload, TransactionHash } from '@concordium/web-sdk';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { vClient } from '../src/consent.mjs';
import { ConcordiumGRPCWebClient } from '@concordium/web-sdk';
import { nodeRelayUrl } from '../src/node-fallback.mjs';
import { signers } from '../src/chain-v2.mjs';

const MCP = 'https://agent-registry-mcp.concordium.com/mcp';
const REG = { index: 12802n, subindex: 0n };
const CARD_URI = 'https://raw.githubusercontent.com/mohamedwael201193/payonce/main/docs/registry/same-name-fixture.v1.json';
const STATE = new URL('../../verify/same-name-fixture.json', import.meta.url);
const J = (o) => JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? v.toString() : v));
import { retryingReads } from '../src/node-retry.mjs';
const c = retryingReads(vClient(), { tries: 10, maxMs: 20000 }); // reads only; sendTransaction is never retried
const S = await signers();
const HD = ConcordiumHdWallet.fromSeedPhrase(process.env.CONCORDIUM_WALLET_SEED_PHRASE, 'Testnet');
const who = { address: '4Vtd6WnC487iKJBh1wL6GkCicrgyhKWcbZMjaX33eJSzTqj1Tg', signer: buildBasicAccountSigner(HD.getAccountSigningKey(0, 1, 5).toString('hex')) };
void S;
let rpcId = 0;
async function mcp(name, args) {
  const r = await fetch(MCP, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: J({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: { network: 'testnet', ...args } } }), signal: AbortSignal.timeout(30000) });
  const b = await r.json(); const t = b.result?.content?.[0]?.text;
  if (b.error || b.result?.isError) throw new Error(`${name}: ${t ?? J(b.error)}`);
  return JSON.parse(t);
}
async function call(receiveName, paramHex, label) {
  const sAddr = AccountAddress.fromBase58(who.address);
  const dry = await c.invokeContract({ invoker: sAddr, contract: ContractAddress.create(REG.index, REG.subindex), method: ReceiveName.fromString(receiveName), parameter: Parameter.fromHexString(paramHex), amount: CcdAmount.fromMicroCcd(0n) });
  if (dry.tag !== 'success') throw new Error(`${label}: dry run refused ${J(dry.reason)}`);
  const used = BigInt(dry.usedEnergy?.value ?? dry.usedEnergy ?? 0);
  const info = await c.getAccountInfo(sAddr);
  const tx = Transaction.updateContract(Payload.updateContract({ amount: CcdAmount.fromMicroCcd(0n), address: ContractAddress.create(REG.index, REG.subindex), receiveName: ReceiveName.fromString(receiveName), message: Parameter.fromHexString(paramHex) }), Energy.create(used + used / 4n + 600n))
    .addMetadata({ sender: sAddr, nonce: info.accountNonce, expiry: TransactionExpiry.futureMinutes(8) }).build();
  const signed = await Transaction.signAndFinalize(tx, who.signer);
  // Retried ONLY when the node never accepted the connection (nothing was sent); any other error stops here.
  // The box cannot open the node's native port (the TLS connection is never established, so nothing is sent);
  // in that case the one send goes through the testnet gRPC-web relay instead.
  let h;
  try { h = (await c.sendTransaction(signed)).toString(); }
  catch (e) { if (!/No connection established/.test(String(e?.message ?? e))) throw e; h = (await new ConcordiumGRPCWebClient(nodeRelayUrl(), 443, { timeout: 30000 }).sendTransaction(signed)).toString(); }
  console.log(`[${label}] sent ${h}`);
  const s = JSON.parse(J(await c.waitForTransactionFinalization(TransactionHash.fromHexString(h), 180_000)));
  return { hash: h, block: s.blockHash, ok: !s.summary?.rejectReason, events_hex: JSON.stringify(s.summary).match(/"[0-9a-f]{20,}"/g)?.map((x) => x.slice(1, -1)) ?? [] };
}

const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
const card = Buffer.from(await (await fetch(CARD_URI, { cache: 'no-store' })).arrayBuffer());
const cardSha = createHash('sha256').update(card).digest('hex');
if (state.token_id == null) {
  const b = await mcp('build_register', { sender: who.address });
  const r = await call(b.receive_name, b.parameter_hex, 'register same-name fixture');
  const ev = r.events_hex.find((x) => x.startsWith('f008') && x.length >= 84);
  if (!r.ok || !ev) throw new Error(`register: no mint event (${r.hash})`);
  state.token_id = Number(Buffer.from(ev.slice(4, 20), 'hex').readBigUInt64LE(0));
  state.register_tx = r.hash; state.owner = who.address;
  writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
}
const cur = await mcp('agent_of', { token_id: state.token_id }); const a = cur.agent ?? cur;
if (a.agent_uri !== CARD_URI || (a.metadata_hash_hex ?? a.metadata_hash) !== cardSha) {
  const b = await mcp('build_set_agent_uri', { token_id: state.token_id, agent_uri: CARD_URI, metadata_hash_hex: cardSha, sender: who.address });
  const r = await call(b.receive_name, b.parameter_hex, `setAgentURI ${state.token_id}`);
  state.pin_tx = r.hash;
}
Object.assign(state, { registry: '<12802,0>', card_uri: CARD_URI, card_sha256: cardSha, copies_name_of: { token_id: 1476, owner: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB', name: 'PayOnce Seller' } });
writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
console.log('RESULT', J(state));
process.exit(0);
