// PayOnce — check_payee: Verification of Payee for an agent about to pay.
//
//   check_payee({ seller, payee, legal_name, country?, buyer? })
//     -> { verdict: MATCH | CLOSE_MATCH | NO_MATCH | UNVERIFIED, payable, evidence_hash, checks[], ... }
//
// Every input is public and re-checkable without keys:
//   1. the payee book on chain (payable_registry_v3.get_payee): bound by the
//      payee account's own signature, version, cooling-off;
//   2. the payee account's credentials on chain (identity-provider index:
//      Test IDP (Business) (provider 2) or Global FinReg (4) = business; others = natural person);
//   3. the zero-knowledge presentation whose sha256 is the book's
//      proof_anchor, re-verified with the node on every check
//      (VerifiablePresentationV1.verifyWithNode, no key, no PayOnce trust);
//   4. the EPC-style name match of the invoice name against the proven name.
// The agent's policy (agent-side) pays only on `payable: true`.
import { decideVop, evidenceHash, presentationAnchor, canonicalJson, legalNameHash, VERDICT, VERDICT_CODE, BUSINESS_IDPS, sha256Hex } from './vop.mjs';
import { revealedAttributes } from './payee-proof.mjs';
import { V3, v3Label, getPayeeRecord, getPayeeAck, accountIdentity, serAcknowledgePayee, credentialsOf } from './vop-chain.mjs';
import { CredentialRegistrationId } from '@concordium/web-sdk';

export class VopError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
import { ADDR, NOT_AN_ADDRESS } from './addr.mjs';

/** Public facts of a presentation JSON (V1 or V0): credential ids, issuers, revealed values, Nonce. */
export function factsFromPresentation(pres) {
  const out = { credIds: [], idpIndexes: [], revealed: revealedAttributes(pres), given: {} };
  const seen = new Set();
  const walk = (v, depth = 0) => {
    if (depth > 12 || v == null) return;
    if (typeof v === 'string') {
      const c = /did:ccd:(?:testnet|mainnet):cred:([0-9a-fA-F]{96})/.exec(v);
      if (c && !seen.has(c[1].toLowerCase())) { seen.add(c[1].toLowerCase()); out.credIds.push(c[1].toLowerCase()); }
      const i = /did:ccd:(?:testnet|mainnet):idp:(\d+)/.exec(v);
      if (i && !out.idpIndexes.includes(Number(i[1]))) out.idpIndexes.push(Number(i[1]));
      return;
    }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return; }
    if (typeof v === 'object') {
      if (v.label === 'Nonce' && v.context != null) out.given.Nonce = typeof v.context === 'string' ? v.context : canonicalJson(v.context);
      for (const x of Object.values(v)) walk(x, depth + 1);
    }
  };
  walk(pres);
  return out;
}

/**
 * deps: {
 *   grpc(): node client (API SDK copy),
 *   kv: { get(ns,key), put(ns,key,val) },
 *   verifyPresentation({ version, presentation }) -> { ok, reason },   // keyless node/verifier check
 *   now(): ms, network: 'Testnet'
 * }
 */
export function createVopService(deps) {
  const B = deps.book ?? V3;
  const now = deps.now ?? Date.now;
  const network = deps.network ?? 'Testnet';
  const verifyCache = new Map(); // anchor -> { at, ok, reason }

  async function reverify(anchor, version, presentation) {
    const hit = verifyCache.get(anchor);
    if (hit && now() - hit.at < 10 * 60_000) return hit;
    const r = await deps.verifyPresentation({ version, presentation });
    const v = { at: now(), ok: !!r.ok, reason: r.reason ?? null, transient: !!r.transient };
    if (r.transient) throw new VopError(503, 'node_busy', 'The node did not answer while re-verifying the payee proof; try again (no verdict given).');
    if (r.ok) verifyCache.set(anchor, v);
    return v;
  }

  /** Find the proof the book's anchor points at (VoP store, the wallet name-proof store, or a labelled stand-in). */
  async function proofFor(payee, anchorOnChain) {
    if (anchorOnChain) {
      const rec = await deps.kv.get('vop_proof', anchorOnChain);
      if (rec?.presentation) return { source: 'vop_proof', ...rec, anchor: anchorOnChain };
      const st = await deps.kv.get('vop_standin', payee);
      if (st && sha256Hex(canonicalJson(st)) === anchorOnChain) return { source: 'standin', standin: st, anchor: anchorOnChain };
    }
    const wp = await deps.kv.get('payee_proof_presentation', payee);
    if (wp?.presentation) return { source: 'wallet_name_proof', version: wp.version, presentation: wp.presentation, anchor: presentationAnchor(wp.presentation) };
    return null;
  }

  /**
   * The name this account is bound under in this book, resolved exactly the way check() resolves it (the book's
   * proof_anchor -> stored presentation, re-verified; or the labelled stand-in whose sha256 is the anchor). For the
   * payee card and badge, so /p never disagrees with check_payee. Never throws on a busy node: name null + note.
   */
  async function identityFor({ seller, payee, rec: given }) {
    if (!ADDR.test(String(payee ?? '')) || !ADDR.test(String(seller ?? ''))) return null;
    const rec = given ?? await getPayeeRecord(await deps.grpc(), seller, payee, B);
    const anchorOnChain = rec?.identity?.proof_anchor ?? null;
    if (!rec || !anchorOnChain) return null;
    const found = await proofFor(payee, anchorOnChain);
    if (!found) return { source: null, name: null, anchor: anchorOnChain, note: 'The payee book points at a proof PayOnce does not hold.' };
    if (found.source === 'standin') {
      const st = found.standin;
      const agrees = rec.identity?.legal_name_hash ? rec.identity.legal_name_hash === legalNameHash(st.legal_name) : true;
      return { source: 'standin', standin: true, name: agrees ? st.legal_name : null, country: st.country ?? null, kind: rec.identity?.kind === 1 ? 'business' : 'person', anchor: anchorOnChain, label: st.label ?? null, name_hash_agrees: agrees };
    }
    let v;
    try { v = await reverify(found.anchor, found.version ?? 'v1', found.presentation); } catch { return { source: found.source, name: null, anchor: anchorOnChain, note: 'The node was busy re-verifying the proof; reload.' }; }
    const facts = factsFromPresentation(found.presentation);
    const business = facts.idpIndexes.length > 0 && facts.idpIndexes.every((i) => (BUSINESS_IDPS[network] ?? []).includes(i));
    const name = business ? facts.revealed.legalName ?? null : [facts.revealed.firstName, facts.revealed.lastName].filter(Boolean).join(' ') || null;
    const ok = v.ok && found.anchor === anchorOnChain;
    return { source: found.source, standin: false, name: ok ? name : null, country: (business ? facts.revealed.legalCountry : facts.revealed.nationality) ?? null, kind: business ? 'business' : 'person', anchor: anchorOnChain, valid: ok, version: found.version ?? 'v1' };
  }

  async function check(input) {
    const payee = String(input?.payee ?? ''); const seller = String(input?.seller || payee);
    const legalName = String(input?.legal_name ?? input?.name ?? '').trim();
    const buyer = input?.buyer ? String(input.buyer) : null;
    if (!ADDR.test(seller) || !ADDR.test(payee)) throw new VopError(400, 'bad_address', `seller and payee: ${NOT_AN_ADDRESS}`);
    if (buyer && !ADDR.test(buyer)) throw new VopError(400, 'bad_address', 'buyer must be a Concordium account address.');
    if (!legalName || legalName.length > 200) throw new VopError(400, 'bad_name', 'legal_name (the payee name on the invoice) is required, up to 200 characters.');
    const c = await deps.grpc();
    const [account, rec] = await Promise.all([accountIdentity(c, payee), getPayeeRecord(c, seller, payee, B)]);
    const book = rec ?? { status: 'NotBound', version: 0, mature_at_ms: null, identity: null };
    const anchorOnChain = rec?.identity?.proof_anchor ?? null;
    const found = await proofFor(payee, anchorOnChain);
    let proof = null; let standin = null;
    if (found?.source === 'standin') standin = found.standin;
    else if (found) {
      const v = await reverify(found.anchor, found.version ?? 'v1', found.presentation);
      proof = { valid: v.ok, error: v.reason, anchor: found.anchor, anchorOnChain, facts: factsFromPresentation(found.presentation), nonceExpected: found.nonce_expected ?? null };
    }
    const result = decideVop({ invoice: { legal_name: legalName, country: input?.country ?? null }, account, proof, book, nowMs: now(), network, standin });
    if (rec && anchorOnChain && proof && proof.anchor !== anchorOnChain) {
      result.checks.push({ id: 'proof_anchor', ok: false, detail: 'the only proof on file is not the one the payee bound on chain' });
      result.payable = false;
      if (result.verdict === VERDICT.MATCH) result.reasons.push('The payee book points at a different proof: not payable until the payee re-binds.');
    }
    const subject = {
      network, contract: v3Label(B), seller, payee, invoice_name: legalName,
      book: rec ? { status: rec.status, version: rec.version, mature_at_ms: rec.mature_at_ms, proof_anchor: anchorOnChain, idp_index: rec.identity.idp_index, kind: rec.identity.kind } : { status: 'NotBound' },
      proof_source: found?.source ?? null, proof_anchor: found?.anchor ?? null,
    };
    result.subject = subject;
    const evidence_hash = evidenceHash(result);
    let ack = null;
    if (buyer) {
      const a = await getPayeeAck(c, buyer, seller, payee, B);
      ack = a ? { ...a, current: rec ? a.version === rec.version : false } : null;
    }
    const recordable = [VERDICT.MATCH, VERDICT.CLOSE_MATCH].includes(result.verdict) && rec?.status === 'Bound';
    return {
      verdict: result.verdict,
      payable: result.payable,
      // A stand-in is a name the seller declared for its own account: it is reported as declared_name, never verified_name.
      verified_name: result.standin ? null : result.verified_name,
      verified_country: result.standin ? null : result.verified_country,
      ...(result.standin ? { declared_name: result.verified_name, declared_country: result.verified_country } : {}),
      name_source: result.standin ? 'declared_by_seller' : (result.verified_name ? 'identity_provider' : null),
      identity_kind: result.identity_kind,
      standin: result.standin,
      reasons: result.reasons,
      checks: result.checks,
      subject,
      evidence_hash,
      checked_at: new Date(now()).toISOString(),
      buyer_ack: ack,
      acknowledge: recordable ? {
        entrypoint: `${B.name}.acknowledge_payee`, contract: v3Label(B),
        parameter: serAcknowledgePayee({ seller, payee, version: rec.version, verdict: VERDICT_CODE[result.verdict], evidence_hash }).toString('hex'),
        note: 'The buyer records the verdict and this evidence hash on chain; pay_ccd / reserve_plt refuse (-30) without it.',
      } : null,
    };
  }

  /** Intake of a presentation from the payee's wallet: verify keylessly, store by anchor, return the identity tuple for propose_payee. */
  async function submitProof(body) {
    const version = body?.version === 'v0' ? 'v0' : 'v1';
    let pres = body?.presentation;
    if (typeof pres === 'string') { try { pres = JSON.parse(pres); } catch { throw new VopError(400, 'bad_presentation', 'presentation is not JSON.'); } }
    if (!pres || typeof pres !== 'object') throw new VopError(400, 'bad_presentation', 'presentation required.');
    const payee = String(body?.payee ?? '');
    if (!ADDR.test(payee)) throw new VopError(400, 'bad_address', 'payee (the account the proof is for) is required.');
    const v = await deps.verifyPresentation({ version, presentation: pres });
    if (!v.ok && v.transient) throw new VopError(503, 'node_busy', `The node did not answer${((x) => (x ? ` (${x})` : ''))(String(v.reason ?? '').slice(0, 120))}; try again.`);
    if (!v.ok) throw new VopError(422, 'proof_invalid', `The presentation did not verify: ${String(v.reason ?? '').slice(0, 200)}`);
    const facts = factsFromPresentation(pres);
    const c = await deps.grpc();
    const account = await accountIdentity(c, payee);
    const creds = new Set(account.credentials.map((x) => x.credId));
    if (!facts.credIds.length || !facts.credIds.every((id) => creds.has(id))) throw new VopError(422, 'not_holder', 'The presenting credential is not a credential of that account.');
    const anchor = presentationAnchor(pres);
    const business = facts.idpIndexes.length > 0 && facts.idpIndexes.every((i) => (BUSINESS_IDPS[network] ?? []).includes(i));
    const name = business ? facts.revealed.legalName : [facts.revealed.firstName, facts.revealed.lastName].filter(Boolean).join(' ') || null;
    const country = (business ? facts.revealed.legalCountry : facts.revealed.nationality) ?? null;
    await deps.kv.put('vop_proof', anchor, { payee, version, presentation: pres, nonce_expected: body?.nonce_expected ?? null, stored_at: new Date(now()).toISOString(), anchor_tx: body?.anchor_tx ?? null });
    return {
      anchor, payee, kind: business ? 'business' : 'person', idp_index: facts.idpIndexes[0] ?? null, revealed: facts.revealed,
      identity: name ? { kind: business ? 1 : 2, idp_index: facts.idpIndexes[0], legal_name_hash: legalNameHash(name), country: /^[A-Z]{2}$/.test(String(country ?? '')) ? country : 'ZZ', proof_anchor: anchor, anchor_tx: body?.anchor_tx ?? null } : null,
      note: name ? 'Pass `identity` to propose_payee (seller), then the payee calls accept_payee with the same proof_anchor.' : 'This proof reveals no name: it cannot stand behind an invoice name (check_payee answers No match for a company name).',
    };
  }

  /**
   * QA path for a wallet-produced presentation (Browser Wallet V&A V1, or V0): verify with the node, find the holder
   * credential's account on chain, say whether it is a single-credential account, what name it reveals and the anchor
   * it would bind under. Stores nothing, sends nothing.
   */
  async function diagnose(body) {
    const version = body?.version === 'v0' ? 'v0' : 'v1';
    let pres = body?.presentation;
    if (typeof pres === 'string') { try { pres = JSON.parse(pres); } catch { throw new VopError(400, 'bad_presentation', 'presentation is not JSON.'); } }
    if (!pres || typeof pres !== 'object') throw new VopError(400, 'bad_presentation', 'presentation required.');
    const facts = factsFromPresentation(pres);
    const v = await deps.verifyPresentation({ version, presentation: pres });
    const c = await deps.grpc();
    const holders = [];
    for (const credId of facts.credIds.slice(0, 4)) {
      try {
        const info = JSON.parse(JSON.stringify(await c.getAccountInfo(CredentialRegistrationId.fromHexString(credId)), (k, x) => (typeof x === 'bigint' ? x.toString() : x)));
        const creds = credentialsOf(info);
        const address = info.accountAddress?.address ?? info.accountAddress ?? null;
        holders.push({ cred_id: credId, account: address, credentials_on_account: creds.length, account_threshold: Number(info.accountThreshold ?? 1), single_credential: creds.length === 1, idps: creds.map((x) => x.idp) });
      } catch (e) {
        holders.push({ cred_id: credId, account: null, error: /not.?found|NOT_FOUND/i.test(String(e?.message ?? e)) ? 'no account on chain has this credential' : String(e?.message ?? e).slice(0, 120) });
      }
    }
    const business = facts.idpIndexes.length > 0 && facts.idpIndexes.every((i) => (BUSINESS_IDPS[network] ?? []).includes(i));
    const name = business ? facts.revealed.legalName ?? null : [facts.revealed.firstName, facts.revealed.lastName].filter(Boolean).join(' ') || null;
    const expected = body?.account && ADDR.test(String(body.account)) ? String(body.account) : null;
    const hints = [];
    if (!v.ok && /credential was not valid/i.test(String(v.reason))) hints.push('The node rejected the credential proof itself: the presentation was not produced from the credential deployed on chain (wrong key/randomness or validity), or the credential has expired. Produce it in the Browser Wallet from a single-credential account.');
    if (holders.some((h) => h.credentials_on_account > 1)) hints.push('The holder account has more than one credential: use a single-credential account for the name proof.');
    if (expected && !holders.some((h) => h.account === expected)) hints.push('The presenting credential is not a credential of the account you named.');
    if (!name) hints.push(business ? 'No legalName revealed.' : 'No firstName/lastName revealed.');
    if (v.transient) hints.push('The node did not answer (rate limit); try again in a minute.');
    return {
      verified: !!v.ok, reason: v.ok ? null : String(v.reason ?? '').slice(0, 300), transient: !!v.transient, version,
      holders, account_matches: expected ? holders.some((h) => h.account === expected) : null,
      kind: business ? 'business' : 'person', idp_indexes: facts.idpIndexes, revealed: facts.revealed, name,
      anchor: presentationAnchor(pres), stored: false, hints,
      next: v.ok ? 'Store it with POST /api/wallet/payee-proof/verify (dashboard R1, anchored request) or POST /api/vop/proofs {payee, presentation}; then POST /api/payee/propose binds it on the demo book.' : null,
    };
  }

  async function getProof(anchor) {
    if (!/^[0-9a-f]{64}$/.test(String(anchor))) throw new VopError(400, 'bad_anchor', 'anchor is a sha256 hex.');
    const rec = await deps.kv.get('vop_proof', anchor);
    if (!rec) throw new VopError(404, 'no_proof', 'No presentation stored under that anchor.');
    return { anchor, recomputed_anchor: presentationAnchor(rec.presentation), ...rec };
  }

  return { check, identityFor, submitProof, getProof, diagnose };
}
