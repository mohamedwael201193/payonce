// PayOnce API: the payee link. /p/<account> shows who an account is paid as, and anyone (a person or an agent) can
// run check_payee against it. Pure over injected readers, so it is tested offline.
//
//   card(account)            -> { account, exists, verified, name, kind, country?, bound: {...}|null, label, links }
//   check(account, name)     -> the check_payee result for (book seller, account, name)
//
// The name is the one the account's owner chose to reveal from their own wallet (a zero-knowledge proof of the
// first and last name, or of a company legal name). Testnet identities are self-asserted mock identities.
import { VopError } from './vop-service.mjs';

const ADDR = /^[1-9A-HJ-NP-Za-km-z]{50}$/;

export function createPayeeCards({ kv, vop, readBook, readAccount, bookSellers, extraBooks = [], primaryLabel = null, findBindTx, now = Date.now, appBase = '', apiBase = '' }) {
  function need(account) {
    if (!ADDR.test(String(account ?? ''))) throw new VopError(400, 'bad_address', 'That is not a Concordium account address.');
  }

  async function card(account) {
    need(account);
    const [acct, proof] = await Promise.all([readAccount(account).catch(() => null), kv.get('payee_proof', account).catch(() => null)]);
    let bound = null;
    let boundRec = null;
    let via = null; // the extra book the record came from (null = the primary book)
    const books = [{ label: null, sellers: bookSellers, read: readBook, vop, bookAddr: null }, ...extraBooks.map((b) => ({ label: b.label ?? null, sellers: b.bookSellers ?? bookSellers, read: b.readBook, vop: b.vop, bookAddr: b.book ?? b.label ?? null }))];
    for (const b of books) {
      for (const seller of b.sellers) {
        const rec = await b.read(seller, account).catch(() => null);
        if (rec && rec.status && rec.status !== 'NotBound') {
          const mature = rec.mature_at_ms != null ? Number(rec.mature_at_ms) <= now() : false;
          const cand = { seller, status: rec.status, version: rec.version, mature_at_ms: rec.mature_at_ms ?? null, hold_over: rec.status === 'Bound' && mature, kind: rec.identity?.kind === 1 ? 'business' : rec.identity?.kind === 2 ? 'person' : null, idp_index: rec.identity?.idp_index ?? null, proof_anchor: rec.identity?.proof_anchor ?? null, book_label: b.label ?? primaryLabel, ...(b.label ? { book: b.label } : {}) };
          if (!bound || (rec.status === 'Bound' && bound.status !== 'Bound')) { bound = cand; via = b; boundRec = rec; }
          if (rec.status === 'Bound') break;
        }
      }
      if (bound?.status === 'Bound') break;
    }
    if (bound && findBindTx) {
      const hash = await findBindTx(account, via?.bookAddr ?? bound.book ?? null).catch(() => null);
      if (hash && /^[0-9a-f]{64}$/i.test(hash)) bound.tx_hash = hash;
    }
    // The name check_payee uses: the proof (or labelled stand-in) the book's proof_anchor points at. The wallet
    // name-proof store (payee_proof) is a second source for accounts that proved a name but are not bound.
    let ident = null;
    if (bound?.status === 'Bound' && boundRec) {
      const v = via?.vop ?? vop;
      if (v?.identityFor) ident = await v.identityFor({ seller: bound.seller, payee: account, rec: boundRec }).catch(() => null);
    }
    const proven = proof?.name ? { name: proof.name, source: 'wallet_name_proof', standin: false } : ident?.name && !ident.standin ? ident : null;
    const standin = !proven && ident?.name && ident.standin ? ident : null;
    const verified = Boolean(proven);
    const name = proven?.name ?? standin?.name ?? null;
    const parts = [];
    if (verified) parts.push(`Verified payee: ${name}`);
    else if (standin) parts.push(`Testnet stand-in payee: ${name}`);
    else parts.push('Unverified payee');
    if (bound?.status === 'Bound') parts.push('bound by the payee’s own signature');
    if (bound?.hold_over) parts.push('hold over');
    if (bound?.version != null) parts.push(`v${bound.version}`);
    const out = {
      account, exists: acct?.exists ?? null, verified, name, kind: proof?.kind ?? ident?.kind ?? bound?.kind ?? null,
      name_source: proven?.source ?? (standin ? 'standin' : null),
      standin: Boolean(standin),
      ...(standin ? { standin_note: 'This name is declared by PayOnce for its own test account and bound on chain by the account’s signature (proof_anchor = sha256 of the declaration). It is not proven by a business identity: no Global FinReg identity has been issued to PayOnce on testnet yet.' } : {}),
      proof: proof ? { version: proof.version, verified_at: proof.verified_at, issuer: proof.issuer ?? null, vra_tx: proof.vra_tx ?? null, vaa_tx: proof.vaa_tx ?? null } : ident?.name && !ident.standin ? { version: ident.version ?? 'v1', verified_at: null, issuer: null, vra_tx: null, vaa_tx: null, anchor: ident.anchor } : null,
      bound, label: parts.join(' · '),
      testnet_note: 'Testnet names are self-asserted mock identities. The chain checks the payee’s signature, the hold, the version and pay once; the name proof is checked by a keyless verifier anyone can re-run.',
      links: {
        page: `${appBase}/p/${account}`,
        check_payee: `${apiBase}/api/check-payee?payee=${account}&seller=${bookSellers[0] ?? account}&legal_name=<name on the invoice>`,
        card_json: `${apiBase}/api/p/${account}`,
        pay_with_wallet: `${appBase}/app?payee=${account}`,
      },
    };
    Object.defineProperty(out, '_via', { value: via, enumerable: false });
    return out;
  }

  async function check(account, name, extra = {}) {
    need(account);
    const c = await card(account);
    const seller = c.bound?.seller ?? bookSellers[0] ?? account;
    const r = await (c._via?.vop ?? vop).check({ seller, payee: account, legal_name: name, country: extra.country, buyer: extra.buyer });
    return { ...r, epc_verdict: String(r.verdict).toLowerCase(), card: { label: c.label, verified: c.verified, name: c.name } };
  }

  return { card, check };
}
