import { motion, useInView, useReducedMotion } from 'framer-motion'
import { useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { CopyButton, EASE, Rise, SvgCheck, Tag } from './bits'
import { verifierCommand, type Snapshot } from './data'

export function docFileFor(id: number, asset: string): string {
  return `../backend/test/invoices/invoice-${String(id).padStart(3, '0')}-v2-${asset}.txt`
}

/** One real run of the published verifier on a v3 payment (agent run, payable 7801 on <13173,0>), recorded 4 Dec 2026. */
export const NPX_TX = 'c057b8f002155aef285e783448e695520ce2cd1fc156682d354db3a125a401ab'
export const NPX_COMMAND = `npx -y payonce-pq-verify@0.5.2 receipt --tx ${NPX_TX}`
const NPX_LINES = [
  'ML-DSA-65 public key equals the pinned key',
  'SLH-DSA public key equals the pinned key',
  'The record hashes to record_sha256',
  'The record names these exact PQ keys',
  'The signed message is PVOPQ2 | record | ledger seq | payment block | binding block',
  'ML-DSA-65 (FIPS 204) signature verifies',
  'SLH-DSA-SHA2-128f (FIPS 205) signature verifies',
  'The record is in the hash-chained verdict ledger at that seq',
  'Chain today: the payment is still in the pinned block',
  'Chain today: same payment, payee and amount (0.05 CCD)',
  'Verdict the agent acted on: MATCH, PayOnce Labs',
]
const NPX_PICK = ['Verdict the agent acted on: MATCH, PayOnce Labs', 'Chain today: same payment, payee and amount (0.05 CCD)', 'ML-DSA-65 and SLH-DSA signatures verify', 'The record is in the hash-chained verdict ledger']

/** Section 7: four checks with self-drawing marks, and the exact npx command that re-runs them (no clone, no account). */
export function Judges({ snapshot }: { snapshot: Snapshot }) {
  void snapshot; void verifierCommand; void docFileFor
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { once: true, amount: 0.35 })
  const still = useReducedMotion()
  const command = NPX_COMMAND
  const checks = useMemo(() => NPX_PICK, [])

  return (
    <section className="po-judges po-section" id="judges" aria-label="For judges">
      <div className="po-wrap po-judges__grid" ref={ref}>
        <div>
          <Rise as="h2" text={'Check it yourself.\nNo account needed.'} className="po-h2" />
          <ul className="po-checks">
            {checks.map((c, i) => (
              <li key={c}>
                <SvgCheck on={seen} delay={i * 0.35} />
                <span>{c}</span>
              </li>
            ))}
          </ul>
          <p className="po-judges__note">
            <Tag kind="recorded">Recorded 4 Dec 2026</Tag>
            <span>A payment by the buyer agent on the v3 payee book, payable 7801. One npx command, no clone: it reads the chain and the public record, with no keys.</span>
          </p>
          <Link to="/app/proof/judges" className="po-btn po-btn--solid">
            Open the judges page
          </Link>
        </div>
        <div className="po-cli" data-dark>
          <header>
            <span>Terminal</span>
            <CopyButton text={command} label="Copy command" />
          </header>
          <pre className="po-mono">
            <span className="po-cli__cmd">$ {command}</span>
            {'\n'}
            {NPX_LINES.map((c, i) => (
              <motion.span
                key={c}
                className="po-cli__line"
                initial={{ opacity: still ? 1 : 0 }}
                animate={{ opacity: seen || still ? 1 : 0 }}
                transition={{ duration: 0.3, ease: EASE, delay: still ? 0 : 0.4 + i * 0.11 }}
              >
                {'ok    '}
                {c}
                {'\n'}
              </motion.span>
            ))}
            <span className="po-cli__sum">OK (11/11)</span>
          </pre>
        </div>
      </div>
    </section>
  )
}
