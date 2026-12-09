import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'framer-motion'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { EASE_INOUT } from './bits'
import { goTo } from './scroll'
import './frontdoor.css'
import { NetworkSwitch } from '../net/NetworkSwitch'
import { useNetwork } from '../net/network'

/** Top links. A `/#id` link scrolls in place on the landing and opens the landing elsewhere. `wide` links show from 1500 px up and always in the menu. */
export const NAV_LINKS: readonly [string, string, ('wide' | undefined)?][] = [
  ['How it works', '/how'],
  ['Try a check', '/#try'],
  ['Proof', '/proof'],
  ['For judges', '/for-judges'],
]

export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="po-mark">
      <rect width="32" height="32" rx="9" className="po-mark__bg" />
      <path d="M9 16.5 14 21.5 23.5 10.5" className="po-mark__tick" />
    </svg>
  )
}

function NavLink({ href, label, className, onDone }: { href: string; label: string; className?: string; onDone?: () => void }) {
  const { pathname } = useLocation()
  if (href.startsWith('/#')) {
    const hash = href.slice(1)
    return (
      <Link to={href} className={className} onClick={(e) => { if (pathname === '/' && goTo(hash)) e.preventDefault(); onDone?.() }}>
        {label}
      </Link>
    )
  }
  return <Link to={href} className={className} onClick={onDone}>{label}</Link>
}

/** The marketing header. Light routes get a solid white bar (`solid`); the landing starts clear over its light hero
    and turns into a floating pill once you scroll. Ink text in both, so it reads on every page. */
export function Nav({ solid = false }: { solid?: boolean }) {
  const { scrollY } = useScroll()
  const [pill, setPill] = useState(false)
  const [open, setOpen] = useState(false)
  useMotionValueEvent(scrollY, 'change', (y) => setPill(!solid && y > 40))
  const close = () => setOpen(false)
  const net = useNetwork()
  const appHref = net === 'mainnet' ? '/app/mainnet?network=mainnet' : '/app'

  return (
    <>
      <motion.header
        className={`po-nav po-nav--fd${pill ? ' is-pill' : ''}${solid ? ' is-solid' : ''}`}
        layout
        transition={{ type: 'spring', stiffness: 300, damping: 34 }}
      >
        <Link to="/" className="po-nav__brand" onClick={(e) => { if (location.pathname === '/' && goTo('#top')) e.preventDefault() }} aria-label="PayOnce, home">
          <Mark />
          <span>PayOnce</span>
        </Link>
        <nav className="po-nav__links" aria-label="Sections">
          {NAV_LINKS.map(([label, href, wide]) => (
            <NavLink key={href} href={href} label={label} className={wide ? 'po-nav__wide' : undefined} />
          ))}
        </nav>
        <div className="po-nav__end">
          <NetworkSwitch compact />
          <a href="/llms.txt" className="po-nav__judges po-nav__agents" data-testid="nav-agents">For agents</a>
          <Link to="/for-judges" className="po-nav__judges po-nav__judges--end" data-testid="nav-judges">
            <i aria-hidden />
            For judges
          </Link>
          <Link to="/try" className="po-btn po-btn--ghost po-btn--sm po-nav__try" data-testid="nav-try">Try it</Link>
          <Link to={appHref} className="po-btn po-btn--solid po-btn--sm po-nav__app">
            Open the app
          </Link>
          <button
            type="button"
            className="po-nav__menu"
            aria-expanded={open}
            aria-controls="po-sheet"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen(!open)}
          >
            <i />
            <i />
          </button>
        </div>
      </motion.header>
      <AnimatePresence>
        {open && (
          <motion.div
            id="po-sheet"
            className="po-sheet"
            initial={{ clipPath: 'circle(0% at 92% 4%)' }}
            animate={{ clipPath: 'circle(150% at 92% 4%)' }}
            exit={{ clipPath: 'circle(0% at 92% 4%)' }}
            transition={{ duration: 0.55, ease: EASE_INOUT }}
          >
            {NAV_LINKS.map(([label, href], i) => (
              <motion.div key={href} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 + i * 0.06 }}>
                <NavLink href={href} label={label} onDone={close} />
              </motion.div>
            ))}
            <Link to="/for-judges" onClick={close}>For judges</Link>
            <a href="/llms.txt" onClick={close} data-testid="nav-agents-sheet">For agents</a>
            <div onClick={(e) => e.stopPropagation()}><NetworkSwitch /></div>
            <Link to={appHref} onClick={close}>Open the app</Link>
            <Link to="/try" className="po-btn po-btn--solid" onClick={close}>
              Try without wallet
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
