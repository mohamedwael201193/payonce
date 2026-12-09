// Scroll reveal for landing sections. Adds `is-in` once the block is on screen (IntersectionObserver, backed by a
// scroll check and a timed fallback), so a reveal can never leave content hidden. Under reduced motion, CSS shows
// everything at rest. Pure class toggle: the motion itself is CSS transforms in landing-x.css.
import { useEffect, useRef, useState, type ReactNode } from 'react'

export function Reveal({ children, className = '', id }: { children: ReactNode; className?: string; id?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (on) return
    const el = ref.current
    if (!el) return
    const check = () => {
      const r = el.getBoundingClientRect()
      if (r.top < window.innerHeight * 0.88 && r.bottom > 0) setOn(true)
    }
    let io: IntersectionObserver | null = null
    if (typeof IntersectionObserver === 'function') {
      io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setOn(true) }, { rootMargin: '0px 0px -12% 0px' })
      io.observe(el)
    }
    check()
    window.addEventListener('scroll', check, { passive: true })
    const t = window.setTimeout(() => setOn(true), 8000)
    return () => { io?.disconnect(); window.removeEventListener('scroll', check); window.clearTimeout(t) }
  }, [on])
  return <div ref={ref} id={id} className={`rv ${className}${on ? ' is-in' : ''}`}>{children}</div>
}
