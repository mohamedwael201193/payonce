import { describe, expect, it } from 'vitest'
import { finalizedRefusal } from './FailureCase'

const row = (over: Record<string, unknown>) => ({ id: 'x', title: 't', got: -28, expected: [-28], recorded_tx: null, ...over }) as never

describe('failure case step 2', () => {
  it('shows only a recorded finalized -28 refusal', () => {
    const tx = 'a'.repeat(64)
    expect(finalizedRefusal({ rows: [row({ id: 'dry' }), row({ id: 'real', recorded_tx: tx })] })?.recorded_tx).toBe(tx)
  })
  it('is absent for dry runs and for other codes', () => {
    expect(finalizedRefusal({ rows: [row({ id: 'dry' }), row({ got: -29, recorded_tx: 'b'.repeat(64) }), row({ got: -5, recorded_tx: 'c'.repeat(64) })] })).toBeNull()
    expect(finalizedRefusal(undefined)).toBeNull()
  })
})
