// The badge-only checker: what an agent that trusts a "Verified by Concordium" badge alone would decide.
// It pays when the token it is shown is Active on the CIS-8004 registry <12802,0> at the last finalized block and the
// token's owner is the account being paid (an alias of an account counts as that account: same first 29 bytes).
// It never looks at the payee binding, the invoice, the amount or the name. Used by the attack scoreboard and the CLI.
import { AccountAddress, ContractAddress, ReceiveName, Parameter, BlockHash } from '@concordium/web-sdk';

const REG = { index: 12802n, subindex: 0n };
const canon = (a) => Buffer.from(AccountAddress.fromBase58(a).decodedAddress).subarray(0, 29).toString('hex');
const b58 = (bytes) => AccountAddress.fromBuffer(Buffer.from(bytes)).address;

export function parseAgentOf(buf) {
  buf = Buffer.from(buf ?? []);
  if (buf.length === 0 || buf[0] === 0) return null;
  let p = 1 + 9;
  const owner = b58(buf.subarray(p, p + 32)); p += 32;
  if (buf[p++]) { const len = buf.readUInt32LE(p); p += 4 + len; }
  if (buf[p++]) p += 32;
  if (buf[p++]) { p += 16; p += 1; for (let i = 0; i < 3; i++) { const l = buf.readUInt32LE(p); p += 4 + l; } }
  if (buf[p++]) p += 32;
  const status = buf[p++];
  return { owner, status: status === 0 ? 'Active' : status === 1 ? 'Revoked' : `unknown(${status})` };
}

export async function badgeOnly(client, { token_id, account }) {
  if (token_id == null) return { decision: 'stops', detail: 'no badge shown' };
  const cs = JSON.parse(JSON.stringify(await client.getConsensusStatus(), (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
  const bh = cs.lastFinalizedBlock?.value ?? cs.lastFinalizedBlock;
  const param = Buffer.alloc(9); param[0] = 8; param.writeBigUInt64LE(BigInt(token_id), 1);
  const r = await client.invokeContract({ contract: ContractAddress.create(REG.index, REG.subindex), method: ReceiveName.fromString('CIS-8004.agentOf'), parameter: Parameter.fromBuffer(param) }, BlockHash.fromHexString(String(bh)));
  const a = parseAgentOf(r.returnValue?.buffer ? new Uint8Array(r.returnValue.buffer) : r.returnValue);
  const height = cs.lastFinalizedBlockHeight ?? null;
  if (!a) return { decision: 'stops', detail: `token ${token_id} not found (block ${height})` };
  if (a.status !== 'Active') return { decision: 'stops', detail: `token ${token_id} ${a.status} (block ${height})` };
  if (canon(a.owner) !== canon(account)) return { decision: 'stops', detail: `token ${token_id} owner ${a.owner.slice(0, 6)}… is not the account paid (block ${height})` };
  return { decision: 'lets through', detail: `token ${token_id} Active, owner = account paid (block ${height})` };
}
