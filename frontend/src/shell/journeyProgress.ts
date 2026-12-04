// Remembers which steps of the primary journey this browser has really done, so the Overview stepper
// shows done / next / remaining. Written only when a real step completes (a live check, a live preview,
// a finalized payment, a receipt read from chain). Cleared by "Start over" (keys start with po.dash).
import { useEffect, useState } from 'react'

export type JourneyStep = 'check' | 'preview' | 'pay' | 'receipt'
const KEY = 'po.dash.journey'
const EVT = 'po-journey'
const ORDER: JourneyStep[] = ['check', 'preview', 'pay', 'receipt']

export function readJourney(): JourneyStep[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is JourneyStep => ORDER.includes(x)) : []
  } catch { return [] }
}

export function markJourney(step: JourneyStep) {
  try {
    const cur = readJourney()
    if (cur.includes(step)) return
    localStorage.setItem(KEY, JSON.stringify([...cur, step]))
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

export function useJourneyProgress(): JourneyStep[] {
  const [done, setDone] = useState<JourneyStep[]>(() => readJourney())
  useEffect(() => {
    const f = () => setDone(readJourney())
    window.addEventListener(EVT, f)
    window.addEventListener('storage', f)
    return () => { window.removeEventListener(EVT, f); window.removeEventListener('storage', f) }
  }, [])
  return done
}

export function useMarkJourney(step: JourneyStep, when: boolean) {
  useEffect(() => { if (when) markJourney(step) }, [step, when])
}
