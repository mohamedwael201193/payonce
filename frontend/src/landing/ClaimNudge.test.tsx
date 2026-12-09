import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { VerdictNext } from './ClaimNudge'

const text = (v: string) => {
  const { unmount } = render(<MemoryRouter><VerdictNext verdict={v} /></MemoryRouter>)
  const t = screen.getByTestId('check-invoice-name').textContent ?? ''
  unmount()
  return t
}

describe('VerdictNext wording by verdict', () => {
  it('No match says the payment is refused and never goes to that account', () => {
    const t = text('NO_MATCH')
    expect(t).toContain('refused')
    expect(t).toContain('never goes to that account')
    expect(t).not.toContain('held')
  })
  it('Close match keeps the held wording', () => {
    const t = text('CLOSE_MATCH')
    expect(t).toContain('held until the invoice and the registered name agree')
    expect(t).not.toContain('refused')
  })
})
