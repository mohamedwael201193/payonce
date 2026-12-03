import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Baselines, MODES } from './Baselines'
import data from './baselines.json'

describe('Executed baselines section', () => {
  it('is copied from the committed evidence file (same run, same decisions)', () => {
    const ev = JSON.parse(readFileSync(resolve(__dirname, '../../../docs/proof/baselines-latest.json'), 'utf8'))
    expect(data.runs_sha256).toBe(ev.runs_sha256)
    expect(data.score).toEqual(ev.score)
    for (const r of data.rows) {
      const first = ev.runs.find((x: { id: string }) => x.id === r.id)
      expect(r.decisions).toEqual(first.decisions)
    }
  })
  it('shows every scenario under all six policies and PayOnce never pays a wrong payee', () => {
    render(<Baselines />)
    for (const r of data.rows) for (const m of MODES) expect(screen.getByTestId(`base-${r.id}-${m.key}`)).toBeTruthy()
    // The score is printed as the evidence number, never an animated count that can freeze mid-way.
    for (const m of MODES) expect(screen.getByTestId(`score-${m.key}`)).toHaveTextContent(`${data.score[m.key].scenarios_correct}/${data.score[m.key].scenarios}`)
    expect(data.score.payonce.paid_wrong_payee).toBe(0)
    expect(data.score.payonce.scenarios_correct).toBe(data.score.payonce.scenarios)
    expect(data.score.wallet_binding.paid_wrong_payee).toBeGreaterThan(0)
    expect(data.score.business_owner.paid_wrong_payee).toBeGreaterThan(0)
    expect(data.score.escrow_payout_hold.paid_wrong_payee).toBeGreaterThan(0)
    expect(data.score.escrow_self_registered.paid_wrong_payee).toBeGreaterThan(data.score.escrow_payout_hold.paid_wrong_payee)
  })
})
