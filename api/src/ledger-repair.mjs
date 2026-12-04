// Applies a PVOR1 chain_repair for one documented incident (seq 7714, 4 Dec 2026).
// Never rewrites earlier entries or PVOH1 anchors. Idempotent: if a repair for that
// break is already in the ledger, this returns it and sends nothing.
import { KNOWN_REPAIR_BREAK_SEQ } from './vop-ledger.mjs';

export async function maybeApplyKnownLedgerRepair({ ledger, pq, waitFinalized, log = console.log } = {}) {
  if (!ledger?.repairBreak) return { skipped: 'no ledger' };
  const p = await pq?.();
  if (!p?.keys || !p?.slh) return { skipped: 'no pq keys' };
  const v = await ledger.verify();
  const named = (v.problems ?? []).filter((x) => x.includes(`seq ${KNOWN_REPAIR_BREAK_SEQ}: prev does not link`));
  const already = (v.repairs ?? []).some((r) => r.break_seq === KNOWN_REPAIR_BREAK_SEQ);
  if (already) return { skipped: 'already repaired', repairs: v.repairs };
  if (!named.length) return { skipped: 'no matching break', ok: v.ok };
  const sign = ({ message }) => {
    const signatures = p.m.dualSign(p.keys, p.slh, message);
    return {
      signatures,
      public_key_sha256: p.m.publicKeyInfo(p.keys).public_key_sha256,
      slh_public_key_sha256: p.m.slhPublicKeyInfo(p.slh).public_key_sha256,
      message,
    };
  };
  const out = await ledger.repairBreak(KNOWN_REPAIR_BREAK_SEQ, { sign, waitFinalized });
  log(`[ledger] PVOR1 chain_repair for seq ${KNOWN_REPAIR_BREAK_SEQ}: ${out.already ? 'already present' : `appended seq ${out.seq}, anchor ${String(out.anchor_tx ?? '').slice(0, 12)}`}`);
  return out;
}
