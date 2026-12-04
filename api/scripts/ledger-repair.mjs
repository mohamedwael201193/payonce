#!/usr/bin/env node
// Apply the documented PVOR1 chain_repair for seq 7714 on the store this process is configured to use
// (DATABASE_URL in production). Idempotent. Never prints seeds, secrets or signatures.
import { ledger, pq } from '../src/vop-routes.mjs';
import { maybeApplyKnownLedgerRepair } from '../src/ledger-repair.mjs';
import { waitForAnchorFinalized } from '../src/receipts.mjs';

const out = await maybeApplyKnownLedgerRepair({
  ledger, pq, waitFinalized: (h) => waitForAnchorFinalized(h, 30, 2000),
  log: (m) => console.log(m),
});
const safe = {
  skipped: out.skipped ?? null,
  already: out.already ?? null,
  seq: out.seq ?? out.repair_seq ?? null,
  anchor_tx: out.anchor_tx ?? out.tx_hash ?? null,
  note: out.note ?? null,
};
console.log(JSON.stringify(safe));
process.exit(out && (out.seq || out.already || out.skipped) ? 0 : 1);
