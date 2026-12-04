// The four answers as chips: what each one makes the agent do. Used in the hero and on /app.
import { VerdictGlyph } from './Figures'
import './design.css'

type V = 'MATCH' | 'CLOSE_MATCH' | 'NO_MATCH' | 'UNVERIFIED'
export const glyphOf = (v: V) => (v === 'MATCH' ? 'match' : v === 'CLOSE_MATCH' ? 'close' : v === 'NO_MATCH' ? 'no' : 'unverified') as 'match' | 'close' | 'no' | 'unverified'

export function VerdictChips({ dark = false }: { dark?: boolean }) {
  const items = [
    { v: 'MATCH', t: 'Match', s: 'pays once' },
    { v: 'CLOSE_MATCH', t: 'Close match', s: 'asks you' },
    { v: 'NO_MATCH', t: 'No match', s: 'pays nothing' },
    { v: 'UNVERIFIED', t: 'Not possible', s: 'asks you' },
  ] as const
  return (
    <ul className={`pvc${dark ? ' pvc--dark' : ''}`} aria-label="The four answers" data-testid="verdict-chips">
      {items.map((x) => (
        <li key={x.v} className={`pvc__item pvc__item--${glyphOf(x.v)}`}>
          <span className="pvc__icon"><VerdictGlyph kind={glyphOf(x.v)} size={20} /></span>
          <span className="pvc__txt"><b>{x.t}</b><small>{x.s}</small></span>
        </li>
      ))}
    </ul>
  )
}
