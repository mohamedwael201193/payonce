// Remembers which steps of the primary journey this connected account has really done, so the
// Overview stepper shows done / next / remaining, and earlier on-chain or past-session steps
// are labelled "Earlier on this account". Written only when a real step completes for that
// account (a live check, a user-requested preview, a finalized payment, a receipt for this
// payer). Cleared by "Start over" (keys start with po.dash).
import { useEffect, useState } from 'react'

export type JourneyStep = 'check' | 'preview' | 'pay' | 'receipt'
const EVT = 'po-journey'
const ORDER: JourneyStep[] = ['check', 'preview', 'pay', 'receipt']

export function journeyKey(account?: string | null): string {
  return account ? `po.dash.journey:${account}` : 'po.dash.journey:anon'
}

export function journeySessionKey(account?: string | null): string {
  return account ? `po.dash.journey-session:${account}` : 'po.dash.journey-session:anon'
}

function readList(key: string): JourneyStep[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is JourneyStep => ORDER.includes(x)) : []
  } catch { return [] }
}

function writeList(key: string, steps: JourneyStep[]) {
  localStorage.setItem(key, JSON.stringify(steps))
}

export function readJourney(account?: string | null): JourneyStep[] {
  return readList(journeyKey(account))
}

export function readSessionJourney(account?: string | null): JourneyStep[] {
  return readList(journeySessionKey(account))
}

/** Steps stored for this account but not completed in the current browser session. */
export function readEarlierJourney(account?: string | null): JourneyStep[] {
  const session = new Set(readSessionJourney(account))
  return readJourney(account).filter((s) => !session.has(s))
}

export type MarkJourneyOpts = {
  /** Past or on-chain activity for this account, not something this session just did. */
  earlier?: boolean
}

export function markJourney(step: JourneyStep, account?: string | null, opts?: MarkJourneyOpts) {
  try {
    const cur = readJourney(account)
    if (!cur.includes(step)) writeList(journeyKey(account), [...cur, step])
    if (!opts?.earlier) {
      const ses = readSessionJourney(account)
      if (!ses.includes(step)) writeList(journeySessionKey(account), [...ses, step])
    }
    window.dispatchEvent(new Event(EVT))
  } catch { /* private mode */ }
}

/** doneUpTo: index of the next step in Connect(0) Check(1) Preview(2) Pay(3) Receipt(4). Steps count only in order. */
export function journeyDoneUpTo(connected: boolean, done: JourneyStep[]): number {
  if (!connected) return 0
  let n = 1
  for (const s of ORDER) { if (!done.includes(s)) break; n++ }
  return n
}

export function useJourneyProgress(account?: string | null): { done: JourneyStep[]; session: JourneyStep[]; earlier: JourneyStep[] } {
  const read = () => ({
    done: readJourney(account),
    session: readSessionJourney(account),
    earlier: readEarlierJourney(account),
  })
  const [state, setState] = useState(read)
  useEffect(() => {
    const f = () => setState(read())
    f()
    window.addEventListener(EVT, f)
    window.addEventListener('storage', f)
    return () => { window.removeEventListener(EVT, f); window.removeEventListener('storage', f) }
  }, [account])
  return state
}

export function useMarkJourney(step: JourneyStep, when: boolean, account?: string | null, opts?: MarkJourneyOpts) {
  useEffect(() => { if (when) markJourney(step, account, opts) }, [step, when, account, opts?.earlier])
}
