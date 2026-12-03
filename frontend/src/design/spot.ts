import type React from 'react'
/** Pointer-follow spotlight: pass as onPointerMove on a .p-spot element. Only sets two CSS variables. */
export function spotMove(e: React.PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}
