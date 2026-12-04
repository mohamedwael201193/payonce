// /protocol: CPQR-1 as its own protocol, with PayOnce as the first product built on it.
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { AgentFlow, AttackPlayground, CodeTabs, MerklePath, VaultLive, WotsChains } from '../components/pq'
import { TopBar } from './DocsShell'
import { REPO, RELEASE } from './data'
import { CPQR_INTEGRATE } from './snippets'
import './docs.css'

function HeroFigure() {
  // A vault door whose lock is a Merkle tree of one-time keys: the root is the keyhole.
  const leaves = Array.from({ length: 8 }, (_, i) => 52 + i * 42)
  return (
    <svg className="pp-key" viewBox="0 0 420 360" role="img" aria-label="A vault whose lock is a Merkle tree of one-time keys">
      <rect x="16" y="16" width="388" height="328" rx="28" fill="#fff" stroke="#e6dccb" strokeWidth="2" />
      <rect x="40" y="40" width="340" height="280" rx="20" fill="#f7f2e9" stroke="#0e1219" strokeWidth="2" className="draw" pathLength={1} />
      {leaves.map((x, i) => {
        const p1 = 52 + Math.floor(i / 2) * 84 + 21
        return <path key={i} d={`M${x} 262 C${x} 236 ${p1} 236 ${p1} 212`} fill="none" stroke={i === 5 ? '#e8541a' : '#0e1219'} strokeWidth={i === 5 ? 3 : 1.5} className="draw" pathLength={1} style={{ animationDelay: `${0.3 + i * 0.05}s` }} />
      })}
      {[0, 1, 2, 3].map((k) => {
        const x = 73 + k * 84, px = 115 + Math.floor(k / 2) * 168
        return <path key={k} d={`M${x} 200 C${x} 175 ${px} 172 ${px} 150`} fill="none" stroke={k === 2 ? '#e8541a' : '#0e1219'} strokeWidth={k === 2 ? 3 : 1.5} className="draw" pathLength={1} style={{ animationDelay: `${0.7 + k * 0.06}s` }} />
      })}
      {[0, 1].map((k) => {
        const x = 115 + k * 168
        return <path key={k} d={`M${x} 140 C${x} 115 210 116 210 98`} fill="none" stroke={k === 1 ? '#e8541a' : '#0e1219'} strokeWidth={k === 1 ? 3 : 1.5} className="draw" pathLength={1} style={{ animationDelay: `${1 + k * 0.06}s` }} />
      })}
      {leaves.map((x, i) => <rect key={i} x={x - 13} y={262} width={26} height={26} rx={6} fill={i === 5 ? '#e8541a' : i < 2 ? '#e3f4e8' : '#fff'} stroke="#0e1219" strokeWidth="1.5" />)}
      <circle cx="210" cy="82" r="22" fill="#0e1219" />
      <circle cx="210" cy="77" r="6" fill="#fff" /><path d="M206.5 80 L204 94 H216 L213.5 80 Z" fill="#fff" />
      <circle cx="210" cy="82" r="30" fill="none" stroke="#e8541a" strokeWidth="2" className="blink" />
      <text x="210" y="306" textAnchor="middle" style={{ font: "600 11px 'JetBrains Mono', monospace", fill: '#4d4a44' }}>1,024 one-time keys · one root on chain</text>
    </svg>
  )
}

export function ProtocolPage() {
  useEffect(() => { document.title = 'CPQR-1: Concordium PQ Release · by PayOnce' }, [])
  return (
    <div className="pd pp">
      <TopBar />
      <main id="main">
        <section className="pp-hero">
          <div className="pp-wrap pp-hero-grid">
            <div className="pd-reveal">
              <span className="pp-eyebrow">Open protocol · live on Concordium testnet</span>
              <h1>CPQR-1: Concordium <span>PQ Release</span></h1>
              <p className="pp-sub">Funds leave the vault only when the human's post-quantum key signs, checked on chain, to a payee the agent verified.</p>
              <div className="pp-ctas">
                <a className="pd-btn" href="#break">Try to break it</a>
                <Link className="pd-btn ghost" to="/docs/cpqr-integrate">Integrate in 5 minutes</Link>
              </div>
              <div className="pp-facts" aria-label="Key facts">
                <span>WOTS+ · SHA-256 · Merkle</span><span>verified on chain</span><span>VoP Match gate</span><span>no admin key</span>
              </div>
            </div>
            <HeroFigure />
          </div>
        </section>

        <section className="pp-sec pp-band" id="break">
          <div className="pp-wrap">
            <h2>Break the Vault</h2>
            <p className="lead">100 testnet CCD wait in lock 1. Every attack below is sent to the live verifier; the same attacks were sent on chain and refused.</p>
            <div className="pp-two">
              <VaultLive />
              <AttackPlayground />
            </div>
          </div>
        </section>

        <section className="pp-sec" id="how">
          <div className="pp-wrap">
            <h2>How one release is signed</h2>
            <p className="lead">The human's key signs a digest of the exact release: vault, lock, payee, amount. The agent can carry it; nobody can change it. Real SHA-256, computed in your browser with the spec's public test key.</p>
            <WotsChains />
            <MerklePath />
          </div>
        </section>

        <section className="pp-sec pp-band" id="integrate">
          <div className="pp-wrap">
            <h2>Five-minute integration</h2>
            <p className="lead"><code>payonce-pq-verify@0.2.0</code> signs locally and verifies anywhere. The contract is a verifiable build; the vectors are in the spec.</p>
            <CodeTabs id="pp-int" tabs={CPQR_INTEGRATE} />
          </div>
        </section>

        <section className="pp-sec" id="built-on">
          <div className="pp-wrap">
            <h2>Built on CPQR-1</h2>
            <div className="pp-show">
              <svg width="56" height="56" viewBox="0 0 48 48" aria-hidden="true"><rect x="1.5" y="1.5" width="45" height="45" rx="13" fill="#9A3412" /><circle cx="24" cy="24" r="13" fill="none" stroke="#fff" strokeWidth="4.6" strokeLinecap="round" strokeDasharray="71.2 10.5" /><path d="M16 24.5l5.5 5.5L35 15" fill="none" stroke="#fff" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <div>
                <h3>PayOnce: accountable AI agents</h3>
                <p>A verified human, a badged agent, a payee checked before it pays, and a record signed post-quantum. The first CPQR-1 release paid devmo after its VoP Match: <a className="pq-a" href={`https://ccdexplorer.io/testnet/transaction/${RELEASE.tx}`} target="_blank" rel="noreferrer">{RELEASE.tx.slice(0, 8)}…</a></p>
              </div>
              <Link className="pd-btn" to="/app">Open PayOnce</Link>
            </div>
            <AgentFlow />
            <div className="pd-cards">
              <a className="pd-card" href={`${REPO}/blob/main/docs/CPQR-1.md`} target="_blank" rel="noreferrer"><span className="pq-tag">Spec</span><b>docs/CPQR-1.md</b><span>Algorithm, message formats, contract rules, threat model, test vectors.</span></a>
              <a className="pd-card" href="https://www.npmjs.com/package/payonce-pq-verify" target="_blank" rel="noreferrer"><span className="pq-tag">npm</span><b>payonce-pq-verify@0.2.0</b><span>CLI, library and MCP server: keygen, register, sign, verify, status.</span></a>
              <Link className="pd-card" to="/docs/cpqr"><span className="pq-tag">Docs</span><b>Protocol docs</b><span>Roles, cost, rules and errors, integration.</span></Link>
            </div>
          </div>
        </section>
      </main>
      <footer className="pp-foot">
        <div className="pp-wrap">
          <span>CPQR-1 reference implementation by PayOnce, built by devmo.</span>
          <span><a href={REPO} target="_blank" rel="noreferrer">GitHub</a> · <Link to="/docs">Docs</Link> · <Link to="/">PayOnce</Link></span>
        </div>
      </footer>
    </div>
  )
}
export default ProtocolPage
