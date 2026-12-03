// Hairline figures: isometric line drawings, 1px strokes on white faces, original code (style ref: hairline figures).
// One projection helper and one prism primitive; each figure is a small composition of prisms, rails and labels.
// Colours come from CSS custom properties (figures.css), so the same figure sits on the landing and in /app.
import type { ReactNode } from 'react'
import './figures.css'

const C = Math.cos(Math.PI / 6)
const S = 0.5
type P3 = [number, number, number]
const iso = ([x, y, z]: P3) => [(x - y) * C, (x + y) * S - z] as const
const pts = (ps: P3[]) => ps.map((p) => iso(p).map((n) => n.toFixed(1)).join(',')).join(' ')

function Prism({ x, y, z = 0, w, d, h, tone = '', children }: { x: number; y: number; z?: number; w: number; d: number; h: number; tone?: string; children?: ReactNode }) {
  const t = z + h
  return (
    <g className={`hl-prism ${tone}`}>
      <polygon className="hl-face hl-face--r" points={pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, t], [x + w, y, t]])} />
      <polygon className="hl-face hl-face--l" points={pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, t], [x, y + d, t]])} />
      <polygon className="hl-face hl-face--t" points={pts([[x, y, t], [x + w, y, t], [x + w, y + d, t], [x, y + d, t]])} />
      {children}
    </g>
  )
}
const Line = ({ a, b, className = 'hl-line' }: { a: P3; b: P3; className?: string }) => { const [x1, y1] = iso(a); const [x2, y2] = iso(b); return <line className={className} x1={x1} y1={y1} x2={x2} y2={y2} /> }
const Dot = ({ at, className = 'hl-dot' }: { at: P3; className?: string }) => { const [x, y] = iso(at); return <circle className={className} cx={x} cy={y} r={3} /> }

/** Invoice -> agent check -> payee book -> chain -> PQ record. `active` (0-4) lights one station; 5 = all done.
    Stations sit along the x-y diagonal, which the isometric projection draws as a horizontal row. */
export function FlowFigure({ active = -1, labels = true }: { active?: number; labels?: boolean }) {
  const on = (i: number) => (i === active ? 'is-active' : i < active ? 'is-done' : '')
  const B = [0, 1, 2, 3, 4].map((i) => [i * 44, -i * 44] as const)
  const at = (i: number, dx: number, dy: number, z = 0): P3 => [B[i][0] + dx, B[i][1] + dy, z]
  const L = [['Invoice', 'name + account'], ['Agent check', 'Match / No match'], ['Payee book', 'bound by its owner'], ['Concordium', 'paid exactly once'], ['PQ record', 'ML-DSA + SLH-DSA']]
  return (
    <svg className="hl-fig hl-fig--flow" viewBox="-40 -62 390 128" role="img" aria-label="Invoice, agent check, payee book, Concordium, post-quantum record">
      <Line a={at(0, 16, 16)} b={at(4, 16, 16)} className="hl-rail" />
      <Line a={at(0, 16, 16)} b={at(4, 16, 16)} className="hl-flow" />
      <g className={on(0)}>
        <Prism x={B[0][0]} y={B[0][1]} w={32} d={32} h={3} />
        {[0, 1, 2].map((i) => <Line key={i} a={at(0, 6, 7 + i * 8, 3)} b={at(0, 26 - i * 5, 7 + i * 8, 3)} className="hl-ink" />)}
      </g>
      <g className={on(1)}>
        <Prism x={B[1][0]} y={B[1][1]} w={30} d={30} h={12} />
        {(() => { const [cx, cy] = iso(at(1, 15, 15, 12)); return <><line className="hl-ink" x1={cx} y1={cy - 4} x2={cx} y2={cy} /><ellipse className="hl-lens" cx={cx} cy={cy - 10} rx={11} ry={6.5} /></> })()}
      </g>
      <g className={on(2)}>
        <Prism x={B[2][0]} y={B[2][1]} w={28} d={28} h={30}>
          {[7, 15, 23].map((z) => <Line key={z} a={at(2, 4, 28, z)} b={at(2, 24, 28, z)} className="hl-ink" />)}
        </Prism>
      </g>
      <g className={on(3)}>
        {[0, 1, 2].map((i) => <Prism key={i} x={B[3][0] + (i % 2) * 2} y={B[3][1] - (i % 2) * 2} z={i * 11} w={28} d={28} h={9} />)}
      </g>
      <g className={on(4)}>
        <Prism x={B[4][0]} y={B[4][1]} w={30} d={30} h={7} tone="hl-prism--seal" />
        {[0, 1, 2].map((i) => <Line key={`a${i}`} a={at(4, 7 + i * 8, 3, 7)} b={at(4, 7 + i * 8, 27, 7)} className="hl-ink hl-ink--soft" />)}
        {[0, 1, 2].map((i) => <Line key={`b${i}`} a={at(4, 3, 7 + i * 8, 7)} b={at(4, 27, 7 + i * 8, 7)} className="hl-ink hl-ink--soft" />)}
      </g>
      {B.map((_, i) => <Dot key={i} at={at(i, 16, 16)} className={`hl-dot ${on(i)}`} />)}
      {labels ? B.map((_, i) => { const [x, y] = iso(at(i, 16, 16)); return <g key={i} className="hl-label"><text x={x} y={y + 30} textAnchor="middle">{L[i][0]}</text><text className="hl-label__sub" x={x} y={y + 42} textAnchor="middle">{L[i][1]}</text></g> }) : null}
    </svg>
  )
}

/** The PayOnce PQ Bridge: Concordium's Ed25519 chain below, a post-quantum attestation deck above, anchored by pins. */
export function BridgeFigure() {
  return (
    <figure className="hl-figure">
      <BridgeSvg />
      <figcaption className="hl-caption">
        <span><i className="hl-key hl-key--seal" />PayOnce PQ Bridge · ML-DSA-65 + SLH-DSA, hashes anchored on chain</span>
        <span><i className="hl-key" />Concordium testnet · Ed25519 accounts and consensus, unchanged</span>
      </figcaption>
    </figure>
  )
}
function BridgeSvg() {
  const blocks = [0, 1, 2, 3, 4]
  return (
    <svg className="hl-fig hl-fig--bridge" viewBox="-130 -40 330 200" role="img" aria-label="PayOnce PQ Bridge: post-quantum attestations anchored to Concordium blocks">
      {blocks.map((i) => <Prism key={i} x={i * 44} y={60} w={34} d={34} h={12} />)}
      {blocks.slice(0, 4).map((i) => <Line key={`c${i}`} a={[i * 44 + 34, 77, 6]} b={[i * 44 + 44, 77, 6]} className="hl-ink" />)}
      {[0, 2, 4].map((i) => <Line key={`p${i}`} a={[i * 44 + 17, 77, 12]} b={[i * 44 + 17, 77, 58]} className="hl-pin" />)}
      {[0, 2, 4].map((i) => <Dot key={`d${i}`} at={[i * 44 + 17, 77, 12]} className="hl-dot is-active" />)}
      <Prism x={-6} y={58} z={58} w={222} d={38} h={5} tone="hl-prism--seal" />
      {Array.from({ length: 12 }, (_, i) => <Line key={`l${i}`} a={[i * 18 + 2, 62, 63]} b={[i * 18 + 2, 92, 63]} className="hl-ink hl-ink--soft" />)}
      {/* padlock on the deck */}
      <Prism x={92} y={68} z={63} w={18} d={14} h={14} />
      {(() => { const [cx, cy] = iso([101, 75, 77]); return <path className="hl-ink" d={`M${cx - 6} ${cy} v-7 a6 6 0 0 1 12 0 v7`} fill="none" /> })()}
    </svg>
  )
}

/** A riffle of receipts: the hash-chained verdict ledger. */
export function LedgerFigure() {
  return (
    <svg className="hl-fig hl-fig--ledger" viewBox="-90 -70 200 170" role="img" aria-label="Hash-chained verdict ledger">
      <Prism x={0} y={0} w={70} d={50} h={10} />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <Prism x={8 + i * 11} y={8} z={10} w={2} d={34} h={34 + (i % 2) * 6} tone={i === 4 ? 'hl-prism--seal' : ''} />
        </g>
      ))}
      {[0, 1, 2, 3].map((i) => <Line key={i} a={[10 + i * 11, 25, 48]} b={[19 + i * 11, 25, 48]} className="hl-pin" />)}
    </svg>
  )
}

export function StatTiles({ items }: { items: { k: string; v: ReactNode; sub?: ReactNode; tone?: 'ok' | 'accent' | '' }[] }) {
  return (
    <dl className="hl-stats">
      {items.map((s) => (
        <div key={s.k} className={`hl-stat ${s.tone ? `hl-stat--${s.tone}` : ''}`}>
          <dt>{s.k}</dt>
          <dd><b>{s.v}</b>{s.sub ? <small>{s.sub}</small> : null}</dd>
        </div>
      ))}
    </dl>
  )
}

export type ReceiptLine = { k: string; v: ReactNode; strong?: boolean }

/** A receipt printer (style ref: dqnamo's lab): a dark head with the status, a paper roll that prints out once. */
export function ReceiptPrinter({ title, total, status, lines, footer, id }: { title: string; total: string; status: string; lines: ReceiptLine[][]; footer?: ReactNode; id?: string }) {
  return (
    <div className="hl-printer" data-testid="receipt-printer" id={id}>
      <div className="hl-printer__head">
        <div className="hl-printer__screen">
          <div><b>{title}</b><span>{status}</span></div>
          <div className="hl-printer__total"><small>Total</small><b>{total}</b></div>
        </div>
        <i className="hl-printer__slot" aria-hidden />
      </div>
      <div className="hl-printer__roll">
        <div className="hl-paper">
          <div className="hl-paper__logo" aria-hidden>
            <svg viewBox="0 0 24 24" width="28" height="28"><rect x="1" y="1" width="22" height="22" rx="5" fill="currentColor" /><path d="M6.5 12.5l3.5 3.5 7.5-8" stroke="var(--po-paper-bg, #fff)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>PAYONCE</span>
          </div>
          {lines.map((group, gi) => (
            <dl key={gi} className="hl-paper__group">
              {group.map((l) => <div key={l.k} className={l.strong ? 'is-strong' : ''}><dt>{l.k}</dt><dd>{l.v}</dd></div>)}
            </dl>
          ))}
          {footer ? <div className="hl-paper__foot">{footer}</div> : null}
        </div>
      </div>
    </div>
  )
}
