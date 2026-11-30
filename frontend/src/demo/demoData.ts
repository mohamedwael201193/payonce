// /demo data: one run, six screens. The page never invents values: it shows
// whatever a DemoRun holds. Source order: (1) GET /api/demo/run, a live run
// (under an hour old), (2) the last real run from the API, named by its age,
// (3) the bundled RECORDED_RUN, a real earlier run on contract v3, only when
// the API cannot answer. Whichever one is on screen is labelled.
import { timedFetch, API_BASE } from '../lib/api'

export interface DemoTx {
  hash: string
}
export interface DemoRefusal extends DemoTx {
  code: number
  name: string
}
/** live: produced by the API within the last hour. recent: a real run from the API, older than that (named by its age).
    replay: the bundled recording, shown only when the API cannot give a run. */
export type RunSource = 'live' | 'recent' | 'replay'
export interface DemoRun {
  /** true only when the API produced this run within the last hour */
  live: boolean
  source?: RunSource
  /** seconds since the API produced the run (live and recent runs only) */
  ageSecs?: number
  /** the sponsored fee of the payment, in CCD, when the run reports it */
  feeCcd?: number
  /** One line shown under the stage: what the visitor is looking at. */
  label: string
  invoice: { amount: string; due: string | null }
  good: { account: string; ticks: string[] }
  paid: DemoTx
  impostor: { account: string; headline: string; refusal: DemoRefusal | null }
  again: DemoRefusal
}

const EXPLORER = 'https://ccdexplorer.io/testnet/transaction/'
export const txUrl = (h: string) => `${EXPLORER}${h}`

/** A real run on contract v3, demo book <13173,0>, 30 Nov 2026 (payable 148): the buyer agent checked "PayOnce Labs"
    (Match), paid once (sponsored), and a second payment was refused on chain (-5 WrongStatus). The lookalike account
    claimed the same name: Verification not possible, and its forced payment was refused on chain (-29 PayeeNotMature). */
export const RECORDED_RUN: DemoRun = {
  live: false,
  source: 'replay',
  label: 'Replay of a recorded run on contract v3, demo book <13173,0>, 30 Nov 2026. Testnet. "PayOnce Labs" is a labelled testnet stand-in name.',
  feeCcd: 23.582489,
  invoice: { amount: '0.5 CCD', due: '2026-12-07' },
  good: {
    account: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB',
    ticks: ['Match: PayOnce Labs (testnet stand-in)', 'Payee bound on chain, v1', 'Cooling-off over', 'Acknowledged on chain by the buyer agent'],
  },
  paid: { hash: '605bbf2c1289f92d8205c316f3887620787c03130048ecf9f65e2ac3236ec641' },
  impostor: {
    account: '4HE6cWRBPrrriCq3eu23xDTM5qCe6ginJUYA3Vrz7yQCxwRjNB',
    headline: 'Verification not possible: a lookalike account (same first 1 and last 4 characters as the real payee, 0 CCD) claims "PayOnce Labs". Nothing sent.',
    refusal: { code: -29, name: 'PayeeNotMature', hash: '0604e5db6f949131b74142712dbe62e1b8b56b41fb47d1f18572dd58fc8bf6c5' },
  },
  again: {
    code: -5,
    name: 'WrongStatus',
    hash: '1ea2c3b4c2c87b471540a639f286a0f2d5ab7dc0e53fe2b2e923c18075953ba9',
  },
}

const HASH = /^[0-9a-f]{64}$/i
const isRefusal = (r: unknown): r is DemoRefusal =>
  !!r && typeof (r as DemoRefusal).code === 'number' && typeof (r as DemoRefusal).name === 'string' && HASH.test((r as DemoRefusal).hash)

/** detail.paid_fee.sponsor.cost is in microCCD. */
export function feeCcdOf(raw: unknown): number | undefined {
  const cost = (raw as { detail?: { paid_fee?: { sponsor?: { cost?: unknown } } } })?.detail?.paid_fee?.sponsor?.cost
  const n = Number(cost)
  return Number.isFinite(n) && n > 0 ? n / 1e6 : undefined
}

function complete(r: Partial<DemoRun>): boolean {
  if (!r || typeof r.label !== 'string') return false
  if (!r.invoice || !r.good || !Array.isArray(r.good.ticks) || !r.paid || !HASH.test(r.paid.hash)) return false
  if (!r.impostor || typeof r.impostor.account !== 'string' || !isRefusal(r.again)) return false
  if (r.impostor.refusal != null && !isRefusal(r.impostor.refusal)) return false
  return true
}

/** Accepts only a complete run that is under an hour old. */
export function parseLiveRun(raw: unknown, now = Date.now()): DemoRun | null {
  const r = raw as Partial<DemoRun> & { generated_at?: string }
  if (!r || r.live !== true) return null
  const at = r.generated_at ? Date.parse(r.generated_at) : NaN
  if (!Number.isFinite(at) || now - at > 3_600_000) return null
  if (!complete(r)) return null
  return { ...(r as DemoRun), live: true, source: 'live', feeCcd: feeCcdOf(r), ageSecs: Math.max(0, Math.round((now - at) / 1000)) }
}

/** A complete real run from the API that is over an hour old but under a day: shown with its age, never as live. */
export const RECENT_MAX_MS = 24 * 3_600_000
export function parseRecentRun(raw: unknown, now = Date.now()): DemoRun | null {
  const r = raw as Partial<DemoRun> & { generated_at?: string }
  if (!r) return null
  const at = r.generated_at ? Date.parse(r.generated_at) : NaN
  if (!Number.isFinite(at) || now - at > RECENT_MAX_MS || !complete(r)) return null
  return { ...(r as DemoRun), live: false, source: 'recent', feeCcd: feeCcdOf(r), ageSecs: Math.max(0, Math.round((now - at) / 1000)) }
}

export interface DemoProgressStep { key: string; label: string; hash: string }
export interface DemoFeed {
  run: DemoRun
  /** the API is producing a fresh run right now */
  refreshing: boolean
  /** transactions of that fresh run, in the order they landed */
  progress: DemoProgressStep[]
}

export function parseProgress(raw: unknown): DemoProgressStep[] {
  const steps = (raw as { steps?: unknown })?.steps
  if (!Array.isArray(steps)) return []
  return steps.filter((x): x is DemoProgressStep => !!x && typeof x.label === 'string' && typeof x.key === 'string' && HASH.test(String(x.hash)))
    .map((x) => ({ key: x.key, label: x.label, hash: x.hash.toLowerCase() }))
}

/** "just now", "12 min ago", "3 h ago", "2 days ago". */
export function ago(secs: number | undefined): string {
  if (secs == null || !Number.isFinite(secs)) return ''
  if (secs < 90) return 'just now'
  const m = Math.round(secs / 60)
  if (m < 90) return `${m} min ago`
  const h = Math.round(secs / 3600)
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`
}

/** The run's sentence counts shared characters of the real impostor; the diagram under it may show a different,
    clearly labelled lookalike. Keep the counts in the diagram only so the two never disagree. */
export function impostorHeadline(h: string): string {
  return h.replace(/a lookalike account \(same first \d+ and last \d+ characters as the real payee,\s*/i, 'a different account (')
}

/** Give up on a fresh run quickly: the page must always be clickable. */
export const DEMO_LOAD_MS = 5_000

function deadline(ms: number, signal?: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    const t = setTimeout(() => reject(new DOMException('Timeout', 'TimeoutError')), ms)
    if (!signal) return
    const onAbort = () => {
      clearTimeout(t)
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
    }
    if (signal.aborted) { onAbort(); return }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** The run to show, whether the API is making a fresh one, and the hashes of that one as they land.
    Order: a live run, else the last real run (with its age), else the labelled recording. */
export async function loadDemoFeed(signal?: AbortSignal, timeoutMs = DEMO_LOAD_MS): Promise<DemoFeed> {
  try {
    const res = await Promise.race([
      timedFetch(`${API_BASE}/api/demo/run`, signal ? { signal } : undefined),
      deadline(timeoutMs, signal),
    ])
    if (res.ok) {
      const raw = await res.json()
      const refreshing = (raw as { refreshing?: unknown })?.refreshing === true
      const progress = refreshing ? parseProgress((raw as { progress?: unknown }).progress) : []
      const run = parseLiveRun(raw) ?? parseRecentRun(raw)
      if (run) return { run, refreshing, progress }
      return { run: RECORDED_RUN, refreshing, progress }
    }
  } catch {
    /* timeout, abort, or API busy: labelled replay */
  }
  return { run: RECORDED_RUN, refreshing: false, progress: [] }
}

export async function loadDemoRun(signal?: AbortSignal, timeoutMs = DEMO_LOAD_MS): Promise<DemoRun> {
  return (await loadDemoFeed(signal, timeoutMs)).run
}

/** Ask for the demo run early (landing page) so the API wakes up and, if the last run is old, starts a fresh one before the visitor opens /demo. Never throws. */
export function warmDemoRun(): void {
  if (typeof fetch !== 'function') return
  void loadDemoFeed(undefined, 15_000).catch(() => {})
}
