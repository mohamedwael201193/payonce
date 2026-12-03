// Count-up for key results: eases from 0 to `value` once the number scrolls into view (~0.9 s).
// Under prefers-reduced-motion the final value is shown at once. The accessible text is always the final value.
import { animate, useInView, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

export function CountUp({ value, decimals = 0, suffix }: { value: number; decimals?: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, amount: 0.5 })
  const still = useReducedMotion()
  const [shown, setShown] = useState(still ? value : 0)
  useEffect(() => {
    if (still) { setShown(value); return }
    if (!inView) return
    const c = animate(0, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setShown(v) })
    return () => c.stop()
  }, [inView, still, value])
  const fmt = (n: number) => n.toFixed(decimals)
  return (
    <span ref={ref} className="po-count">
      <span aria-hidden>{fmt(shown)}{suffix}</span>
      <span className="sr-only">{fmt(value)}{suffix}</span>
    </span>
  )
}
