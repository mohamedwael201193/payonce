// Figure 1: a real WOTS+ signature, computed in the browser with the CPQR-1 §8 test key.
// The signer hashes each of 67 chains m_i steps up from its secret; the verifier hashes the rest of
// the way (15 − m_i) and must land exactly on the public key. Change one letter and it does not.
import { useEffect, useMemo, useRef, useState } from 'react'
import { hex, sha256, utf8 } from './sha256'
import { LEN, bytesEqual, digits, leafHash, pkFromSig, TEST_KEY, testTree, wotsSign } from './wots'
import './pq.css'

const DEFAULT = 'Release 0.01 CCD from lock 0 to devmo'
const short = (b: Uint8Array) => `${hex(b).slice(0, 8)}…${hex(b).slice(-4)}`

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(800)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

function tamperOne(s: string): string {
  if (!s) return 'x'
  const i = Math.floor(s.length / 2)
  const c = s[i]
  const r = c === 'e' ? 'a' : c === ' ' ? '_' : c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()
  return s.slice(0, i) + (r === c ? '#' : r) + s.slice(i + 1)
}

export function WotsChains({ leaf = 5 }: { leaf?: number }) {
  const [text, setText] = useState(DEFAULT)
  const [tampered, setTampered] = useState(false)
  const [phase, setPhase] = useState(2)
  const [run, setRun] = useState(0)
  const [sel, setSel] = useState<number | null>(null)
  const [wrap, width] = useWidth<HTMLDivElement>()

  const tree = useMemo(() => testTree(), [])
  const r = useMemo(() => {
    const d = sha256(utf8(text))
    const m = digits(d)
    const sig = wotsSign(TEST_KEY.skSeed, TEST_KEY.seed, leaf, d)
    const recvText = tampered ? tamperOne(text) : text
    const d2 = sha256(utf8(recvText))
    const m2 = digits(d2)
    const pk = tree.pks[leaf]
    const got = pkFromSig(TEST_KEY.seed, leaf, d2, sig)
    const okChain = got.map((g, i) => bytesEqual(g, pk[i]))
    const lh = leafHash(TEST_KEY.seed, leaf, got)
    return { d, m, sig, recvText, d2, m2, pk, got, okChain, leafOk: bytesEqual(lh, tree.levels[0][leaf]), lh }
  }, [text, tampered, leaf, tree])

  // replay the animation: secret -> signature (phase 1), signature -> public key (phase 2)
  useEffect(() => {
    if (run === 0) return
    setPhase(0)
    const t1 = setTimeout(() => setPhase(1), 60)
    const t2 = setTimeout(() => setPhase(2), 1500)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [run])

  const cols = width < 560 ? 34 : LEN
  const rows = Math.ceil(LEN / cols)
  const cw = 10, ch = 6, gap = 2, bandH = 16 * (ch + gap) + 16
  const W = cols * cw, H = rows * bandH
  const bad = r.okChain.filter((x) => !x).length

  return (
    <div className="pq" ref={wrap}>
      <div className="pq-head">
        <h4 className="pq-title">WOTS+ in your browser: 67 hash chains, one signature</h4>
        <span className="pq-tag">CPQR-1 §8 test key · leaf {leaf}</span>
      </div>
      <div className="pq-row">
        <label className="sr-only" htmlFor="pq-wots-msg">Message to sign</label>
        <input id="pq-wots-msg" className="pq-input" value={text} maxLength={120} onChange={(e) => { setText(e.target.value); setTampered(false); setRun((n) => n + 1) }} />
        <button type="button" className="pq-btn" onClick={() => { setTampered(false); setRun((n) => n + 1) }}>Sign and verify</button>
        <button type="button" className="pq-btn ghost" aria-pressed={tampered} onClick={() => { setTampered((t) => !t); setRun((n) => n + 1) }}>{tampered ? 'Undo the edit' : 'Change one letter'}</button>
      </div>
      <p className="pq-note" style={{ marginTop: 8 }}>
        digest = SHA-256(message) = <span className="pq-mono">{hex(r.d2).slice(0, 32)}…</span> → 64 digits (0–15) + 3 checksum digits
        {tampered && <> · the verifier receives <b className="pq-mono">“{r.recvText}”</b></>}
      </p>
      <div className="pq-digits" aria-label="Digits that choose each chain's position">
        {r.m2.map((v, i) => (
          <i key={i} title={`chain ${i}: digit ${v}`} className={[i >= 64 ? 'cs' : '', tampered && r.m[i] !== v ? 'diff' : '', sel === i ? 'sel' : ''].join(' ')} onClick={() => setSel(i)}>{v.toString(16)}</i>
        ))}
      </div>
      <svg className="pq-chains" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`67 WOTS+ chains; ${LEN - bad} of 67 reach the public key`}>
        {Array.from({ length: LEN }, (_, i) => {
          const col = i % cols, row = Math.floor(i / cols)
          const x = col * cw, y0 = row * bandH
          const mi = r.m[i], mv = r.m2[i], ok = r.okChain[i]
          return (
            <g key={i} onClick={() => setSel(i)} style={{ cursor: 'pointer' }}>
              <rect x={x} y={y0} width={cw - 1} height={bandH - 6} fill="transparent" />
              {Array.from({ length: 16 }, (_, j) => {
                const y = y0 + (15 - j) * (ch + gap)
                const delay = phase === 1 ? (i * 12 + j * 30) : phase === 2 ? (i * 8 + (j - mv) * 35) : 0
                let fill = 'var(--pd-line-2, var(--pq-sunken))'
                if (phase >= 1 && j <= mi) fill = j === mi ? 'var(--pq-ink)' : 'var(--pq-accent)'
                if (phase >= 2 && j > mv) fill = ok ? 'var(--pq-ok)' : 'var(--pq-bad)'
                if (phase >= 2 && j === 15) fill = ok ? 'var(--pq-ok)' : 'var(--pq-bad)'
                return <rect key={j} className="pq-cell" x={x} y={y} width={cw - 3} height={ch} rx={1.5} fill={fill} style={{ transitionDelay: `${delay}ms` }} opacity={sel === null || sel === i ? 1 : 0.45} />
              })}
            </g>
          )
        })}
      </svg>
      <div className="pq-legend">
        <span style={{ ['--sw' as string]: 'var(--pq-accent)' }}>signer hashes up from the secret</span>
        <span style={{ ['--sw' as string]: 'var(--pq-ink)' }}>the signature element (position = digit)</span>
        <span style={{ ['--sw' as string]: 'var(--pq-ok)' }}>verifier hashes on to the public key</span>
      </div>
      {sel !== null && (
        <div className="pq-detail">
          <b>Chain {sel}</b>{sel >= 64 ? ' (checksum)' : ''}: digit {r.m2[sel]} · signature element <span className="pq-mono">{short(r.sig[sel])}</span> · verifier hashes {15 - r.m2[sel]} more times →{' '}
          <span className="pq-mono">{short(r.got[sel])}</span> {r.okChain[sel] ? <span className="pq-ok">= public key</span> : <span className="pq-bad">≠ public key {short(r.pk[sel])}</span>}
        </div>
      )}
      <div className="pq-verdict" aria-live="polite">
        {phase >= 2 && (r.leafOk
          ? <span className="pq-stamp ok" key={`ok${run}`}>67 / 67 chains reach the key · leaf hash matches</span>
          : <span className="pq-stamp bad" key={`bad${run}`}>{bad} of 67 chains miss the key · refused</span>)}
        <span className="pq-note" style={{ margin: 0 }}>
          The checksum digits fall when a message digit rises, so a forger would have to run SHA-256 backwards somewhere. Leaf hash <span className="pq-mono">{short(r.lh)}</span>.
        </span>
      </div>
    </div>
  )
}
