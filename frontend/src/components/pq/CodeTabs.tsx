// Copyable code tabs (CLI, JS, MCP config, …).
import { useState } from 'react'
import './pq.css'

export type CodeTab = { label: string; code: string }
export function CodeTabs({ tabs, id }: { tabs: CodeTab[]; id: string }) {
  const [i, setI] = useState(0)
  const [copied, setCopied] = useState(false)
  const t = tabs[i]
  async function copy() {
    try { await navigator.clipboard.writeText(t.code); setCopied(true); setTimeout(() => setCopied(false), 1400) } catch { setCopied(false) }
  }
  return (
    <div className="pq-code">
      <div className="pq-code-bar">
        <div className="pq-code-tabs" role="tablist" aria-label="Code examples">
          {tabs.map((x, k) => (
            <button key={x.label} type="button" role="tab" id={`${id}-t${k}`} aria-controls={`${id}-p`} aria-selected={k === i} onClick={() => setI(k)}>{x.label}</button>
          ))}
        </div>
        <button type="button" className="pq-copy" onClick={copy} aria-label={`Copy ${t.label} code`}>{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <pre id={`${id}-p`} role="tabpanel" aria-labelledby={`${id}-t${i}`} tabIndex={0}>
        {t.code.split('\n').map((line, k) => (
          <span key={k}>{/^\s*(#|\/\/)/.test(line) ? <span className="c">{line}</span> : line}{'\n'}</span>
        ))}
      </pre>
    </div>
  )
}
