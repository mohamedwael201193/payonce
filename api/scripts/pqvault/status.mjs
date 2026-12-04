import { client, operatorAddress, J } from './chain.mjs';
import { AccountAddress, ContractAddress, ReceiveName, Parameter } from '@concordium/web-sdk';
const c = client();
const addr = AccountAddress.fromBase58(operatorAddress());
const info = await c.getAccountInfo(addr);
console.log('operator', addr.address, 'CCD', Number(info.accountAmount.microCcdAmount) / 1e6, 'nonce', String(info.accountNonce.value ?? info.accountNonce));
for (const a of process.argv.slice(2)) {
  const i = await c.getAccountInfo(AccountAddress.fromBase58(a));
  console.log('account', a, 'CCD', Number(i.accountAmount.microCcdAmount) / 1e6);
}
