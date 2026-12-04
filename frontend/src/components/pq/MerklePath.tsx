// Figure 2: fold one leaf up its authentication path to the published root (CPQR-1 §3), live.
// Tree of the CPQR-1 §8 test key (height 3, 8 one-time keys); the live vault uses height 10.
import { useEffect, useMemo, useState } from 'react'
import { hex } from './sha256'
import { authPath, foldPath, TEST_KEY, testTree } from './wots'
import './pq.css'

const NW = 70, NH = 30
export function MerklePath({ liveHeight = 10 }: { liveHeight?: number }) {
  const tree = useMemo(() => testTree(), [])
  const [leaf, setLeaf] = useState(5)
  const [step, setStep] = useState(3)
  const [forge, setForge] = useState(false)
  const h = TEST_KEY.height

  const path = useMemo(() => {
    const p = authPath(tree.levels, leaf).map((x) => x.slice())
    if (forge) p[1][0] ^= 0x01
    return p
  }, [tree, leaf, forge])
  const nodes = useMemo(() => foldPath(TEST_KEY.seed, leaf, tree.levels[0][leaf], path), [leaf, path])
  const rootOk = hex(nodes[h]) === TEST_KEY.root

  useEffect(() => {
    setStep(0)
    let s = 0
    const id = setInterval(() => { s += 1; setStep(s); if (s >= h) clearInterval(id) }, 650)
    return () => clearInterval(id)
  }, [leaf, forge, h])

  const W = 8 * (NW + 14), H = (h + 1) * 70
  const pos = (lvl: number, idx: number) => {
    const span = 2 ** lvl
    const x = (idx * span + span / 2) * (NW + 14)
    const y = H - 40 - lvl * 70
    return { x, y }
  }
  const onPath = (lvl: number, idx: number) => idx === leaf >> lvl
  const isSib = (lvl: number, idx: number) => lvl < h && idx === ((leaf >> lvl) ^ 1)

  return (
    <div className="pq">
      <div className="pq-head">
        <h4 className="pq-title">Merkle path: one leaf, {h} sibling hashes, one root</h4>
        <span className="pq-tag">tap a leaf</span>
      </div>
      <svg className="pq-tree" viewBox={`-8 0 ${W + 16} ${H}`} role="img" aria-label={`Merkle tree, leaf ${leaf} folded to the root`}>
        {tree.levels.slice(1).map((row, l) => row.map((_, idx) => {
          const lvl = l + 1, p = pos(lvl, idx), a = pos(lvl - 1, idx * 2), b = pos(lvl - 1, idx * 2 + 1)
          const on = onPath(lvl, idx) && step >= lvl
          return (
            <g key={`e${lvl}-${idx}`}>
              <path className={`edge ${on && onPath(lvl - 1, idx * 2) ? 'on' : ''}`} d={`M${a.x} ${a.y - NH / 2} C${a.x} ${a.y - 40} ${p.x} ${p.y + 30} ${p.x} ${p.y + NH / 2}`} />
              <path className={`edge ${on && onPath(lvl - 1, idx * 2 + 1) ? 'on' : ''}`} d={`M${b.x} ${b.y - NH / 2} C${b.x} ${b.y - 40} ${p.x} ${p.y + 30} ${p.x} ${p.y + NH / 2}`} />
            </g>
          )
        }))}
        {tree.levels.map((row, lvl) => row.map((v, idx) => {
          const p = pos(lvl, idx)
          const path_ = onPath(lvl, idx) && step >= lvl
          const cls = lvl === h ? (step >= h ? (rootOk ? 'done' : 'fail') : '') : path_ ? 'path' : isSib(lvl, idx) && step >= lvl ? 'sib' : ''
          const label = lvl === 0 ? `L${idx}` : lvl === h ? (step >= h ? hex(nodes[h]).slice(0, 6) : 'root') : (path_ ? hex(nodes[lvl]).slice(0, 6) : hex(v).slice(0, 6))
          return (
            <g key={`n${lvl}-${idx}`} className={`node ${cls}`} onClick={() => lvl === 0 && setLeaf(idx)} role={lvl === 0 ? 'button' : undefined} aria-label={lvl === 0 ? `Leaf ${idx}` : undefined}>
              <rect x={p.x - NW / 2} y={p.y - NH / 2} width={NW} height={NH} rx={8} />
              <text x={p.x} y={p.y}>{label}</text>
            </g>
          )
        }))}
      </svg>
      <ol className="pq-steps">
        <li className={step >= 0 ? 'on' : ''}><b>leaf {leaf}</b><span>leaf_hash = SHA-256(seed ‖ adrs(1,{leaf}) ‖ pk₀…pk₆₆) = <span className="pq-mono">{hex(nodes[0]).slice(0, 16)}…</span></span></li>
        {path.map((sib, l) => (
          <li key={l} className={step >= l + 1 ? 'on' : ''}><b>level {l + 1}</b><span>{((leaf >> l) & 1) === 0 ? 'node(current, sibling)' : 'node(sibling, current)'} · sibling <span className="pq-mono">{hex(sib).slice(0, 10)}…</span>{forge && l === 1 ? <span className="pq-bad"> (1 bit flipped)</span> : null}</span></li>
        ))}
      </ol>
      <div className="pq-verdict" aria-live="polite">
        {step >= h && (rootOk
          ? <span className="pq-stamp ok" key={`r${leaf}`}>root matches the registered root</span>
          : <span className="pq-stamp bad" key={`f${leaf}`}>root ≠ registered root · refused</span>)}
        <button type="button" className="pq-btn ghost" aria-pressed={forge} onClick={() => setForge((f) => !f)}>{forge ? 'Use the real path' : 'Forge one path bit'}</button>
      </div>
      <p className="pq-note">The live vault key has height {liveHeight}: {(2 ** liveHeight).toLocaleString('en')} one-time keys and a {liveHeight}-hash path ({liveHeight * 32} bytes) in every release.</p>
    </div>
  )
}
