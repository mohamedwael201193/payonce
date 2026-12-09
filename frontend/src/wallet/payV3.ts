// The one CCD pay path for every wallet flow (the /app Run-it flow and the dashboard): contract v3, sponsored.
//   1. acknowledge_payee, when the payer has not acknowledged this payee version yet (sponsored, waits for finality,
//      because the relay dry-runs pay_ccd and the contract refuses it before the acknowledgment: -30).
//   2. pay_ccd on the v3 book, sponsored: POST /api/relay/prepare {entrypoint:'pay_ccd', parameter, amount_micro_ccd, book}
//      then sendSponsoredTransaction. The payer sends only the invoice amount; PayOnce's sponsor pays the network fee.
// There is no unsponsored and no v2 path here.
import { dashApi, type PayLinkTx } from '../dash/contracts'
import { waitForTx, WalletApiError } from './api'
import { WalletTooOld, type WalletSession } from './types'

/** v3 reject codes, as the contract names them (api/src/vop-chain.mjs V3_ERRORS, plus the payable status codes). */
export const V3_REJECTS: Record<number, { name: string; plain: string }> = {
  [-5]: { name: 'WrongStatus', plain: 'This invoice is already paid, so the contract refused a second payment. Nothing moved.' },
  [-16]: { name: 'WrongStatus', plain: 'This payable is no longer open, so the contract refused it. Nothing moved.' },
  [-28]: { name: 'PayeeNotBound', plain: 'The account is not a bound payee in the book. Nothing moved.' },
  [-29]: { name: 'PayeeNotMature', plain: 'The payee is still in its cooling-off hold. Nothing moved.' },
  [-30]: { name: 'PayeeNotAcknowledged', plain: 'The payer has not acknowledged this payee yet. Nothing moved.' },
  [-31]: { name: 'PayeeChanged', plain: 'The payee changed since it was checked. Nothing moved.' },
  [-36]: { name: 'VerdictNotPayable', plain: 'The check result does not allow a payment. Nothing moved.' },
}
export function rejectPlain(code: number, name?: string): string {
  const r = V3_REJECTS[code]
  return `${r?.plain ?? 'The contract refused it. Nothing moved.'} (${name ?? r?.name ?? 'reject'}, code ${code})`
}
/** "…would reject this call (reject code -5)…" -> -5 */
export function rejectCodeOf(e: unknown): number | null {
  const msg = e instanceof Error ? e.message : String(e ?? '')
  const m = /reject(?:ed)?(?: code)?\s*\(?\s*(-?\d+)/i.exec(msg)
  return m ? Number(m[1]) : null
}

export class ChainRefused extends Error {
  code: number
  rejectName: string
  hash: string | null
  constructor(code: number, name: string | undefined, hash: string | null) {
    super(rejectPlain(code, name))
    this.code = code
    this.rejectName = name ?? V3_REJECTS[code]?.name ?? 'reject'
    this.hash = hash
  }
}

/** The wallet is on another Concordium network than this payment: refused before anything is signed. */
export class WrongNetwork extends Error {
  constructor() { super('Your wallet is on another Concordium network. This payment runs on Testnet: switch the wallet to Testnet in its network settings, then pay. Nothing was signed and nothing moved.') ; this.name = 'WrongNetwork' }
}

export interface PayLegs { ack?: string; pay?: string }
type Stage = 'ack' | 'ack-wait' | 'pay' | 'pay-wait'

/** Sponsored call: prepare -> wallet -> finality. Throws ChainRefused on a reject. */
async function sponsored(session: WalletSession, payer: string, entrypoint: string, parameter: string, amountMicro?: string): Promise<string> {
  if (session.chainOk === false) throw new WrongNetwork()
  if (!session.sendSponsored) throw new WalletTooOld()
  const prep = await dashApi.prepare(payer, entrypoint, parameter, amountMicro)
  return session.sendSponsored(prep.transaction, prep.schema)
}
async function final(hash: string): Promise<void> {
  const st = await waitForTx(hash)
  if (st.reject) throw new ChainRefused(st.reject.code, st.reject.name, hash)
  if (st.status !== 'finalized') throw new Error('Still waiting for the chain. Do not pay again; check the transaction in a minute.')
}

/** Pay one v3 invoice from the visitor's wallet, sponsored. onStage reports each step; onLeg each hash as soon as it exists. */
export async function payCcdV3(
  session: WalletSession,
  payer: string,
  t: Pick<PayLinkTx, 'acknowledge' | 'sponsored' | 'invoice'>,
  onStage: (s: Stage) => void = () => {},
  onLeg: (l: PayLegs) => void = () => {},
): Promise<PayLegs> {
  if (!session.sendSponsored) throw new WalletTooOld()
  const legs: PayLegs = {}
  if (t.acknowledge?.parameter) {
    onStage('ack')
    legs.ack = await sponsored(session, payer, t.acknowledge.entrypoint, t.acknowledge.parameter)
    onLeg({ ...legs })
    onStage('ack-wait')
    await final(legs.ack)
  }
  const s = t.sponsored
  if (!s || s.entrypoint !== 'pay_ccd') throw new Error('The API did not return the sponsored pay_ccd for this invoice.')
  onStage('pay')
  legs.pay = await sponsored(session, payer, 'pay_ccd', s.parameter, s.amount_micro_ccd)
  onLeg({ ...legs })
  onStage('pay-wait')
  await final(legs.pay)
  return legs
}

/** The second payment of the same invoice. The relay dry-runs it first; the contract refuses (-5 WrongStatus),
    so nothing is sponsored or sent and nothing is charged. Returns the refusal; throws if the chain would accept it. */
export async function payAgainV3(session: WalletSession, payer: string, t: Pick<PayLinkTx, 'sponsored'>): Promise<{ code: number; name: string; plain: string; hash: string | null }> {
  const s = t.sponsored
  if (!s) throw new Error('The API did not return the sponsored pay_ccd for this invoice.')
  try {
    const hash = await sponsored(session, payer, 'pay_ccd', s.parameter, s.amount_micro_ccd)
    await final(hash)
  } catch (e) {
    if (e instanceof ChainRefused) return { code: e.code, name: e.rejectName, plain: e.message, hash: e.hash }
    const code = e instanceof WalletApiError && e.code === 'would_reject' ? rejectCodeOf(e) : null
    if (code != null) return { code, name: V3_REJECTS[code]?.name ?? 'reject', plain: `${rejectPlain(code)} The contract refused it in a dry run, so nothing was sent and no fee was paid.`, hash: null }
    throw e
  }
  throw new Error('The chain accepted a second payment. This should never happen; please report it.')
}
