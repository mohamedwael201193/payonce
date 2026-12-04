// Read the v3 payee record and the operator's acknowledgment for (seller, payee) on a book.
import { client, operatorAddress } from './chain.mjs';
import { AccountAddress, ContractAddress, ReceiveName, Parameter } from '@concordium/web-sdk';
const [book = '13172', seller, payee] = process.argv.slice(2);
const c = client();
const ab = (a) => Buffer.from(AccountAddress.fromBase58(a).decodedAddress);
async function inv(ep, param) {
  const r = await c.invokeContract({ contract: ContractAddress.create(BigInt(book), 0n), method: ReceiveName.fromString(`payable_registry_v3.${ep}`), parameter: Parameter.fromBuffer(param), invoker: AccountAddress.fromBase58(operatorAddress()) });
  return r.tag === 'success' ? Buffer.from(r.returnValue.buffer) : r;
}
const rec = await inv('get_payee', Buffer.concat([ab(seller), ab(payee)]));
console.log('get_payee bytes', rec.length, rec.toString('hex').slice(0, 20));
// layout: opt(1) seller32 payee32 identity(1+4+32+2+32+opt) status1 version4 proposed8 bound opt mature opt
if (rec[0] === 1) {
  let o = 1 + 64; o += 1 + 4 + 32 + 2; const anchor = rec.subarray(o, o + 32).toString('hex'); o += 32; o += rec[o] === 1 ? 33 : 1;
  const status = rec[o]; o += 1; const version = rec.readUInt32LE(o); o += 4; o += 8;
  const bound = rec[o] === 1 ? rec.readBigUInt64LE(o + 1) : null; o += bound === null ? 1 : 9;
  const mature = rec[o] === 1 ? rec.readBigUInt64LE(o + 1) : null;
  console.log({ status: ['Proposed', 'Bound', 'Revoked'][status], version, proof_anchor: anchor, mature_at: mature && new Date(Number(mature)).toISOString() });
}
const ack = await inv('get_ack', Buffer.concat([ab(operatorAddress()), ab(seller), ab(payee)]));
if (ack[0] === 1) console.log('ack', { version: ack.readUInt32LE(1), verdict: ack[5], evidence: ack.subarray(6, 38).toString('hex') });
else console.log('ack: none');
