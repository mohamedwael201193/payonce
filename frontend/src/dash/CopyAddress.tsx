// An account address truncated in the middle, with a copy button (full value in the title and the clipboard).
import { useState } from 'react'
import { midTruncate } from '../app/Address'

export function CopyAddress({ value, head = 6, tail = 6 }: { value: string; head?: number; tail?: number }) {
  const [copied, setCopied] = useState(false)
  return (
    <span className="ds-addr" title={value}>
      <code>{midTruncate(value, head, tail)}</code>
      <button type="button" className="ds-addr__copy" aria-label={`Copy address ${value}`} onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1400) }).catch(() => {})
      }}>{copied ? 'Copied' : 'Copy'}</button>
    </span>
  )
}
