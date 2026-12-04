import { beforeEach, describe, expect, it } from 'vitest'
import { journeyDoneUpTo, markJourney, readJourney } from './journeyProgress'

describe('journey progress', () => {
  beforeEach(() => localStorage.clear())

  it('starts at Connect when no wallet is connected, even if steps were recorded', () => {
    expect(journeyDoneUpTo(false, [])).toBe(0)
    expect(journeyDoneUpTo(false, ['check', 'preview', 'pay', 'receipt'])).toBe(0)
  })

  it('moves to Check once the wallet is connected', () => {
    expect(journeyDoneUpTo(true, [])).toBe(1)
  })

  it('counts steps only in order', () => {
    expect(journeyDoneUpTo(true, ['preview'])).toBe(1)
    expect(journeyDoneUpTo(true, ['check'])).toBe(2)
    expect(journeyDoneUpTo(true, ['check', 'preview'])).toBe(3)
    expect(journeyDoneUpTo(true, ['check', 'preview', 'pay'])).toBe(4)
    expect(journeyDoneUpTo(true, ['check', 'preview', 'pay', 'receipt'])).toBe(5)
  })

  it('stores each completed step once', () => {
    markJourney('check')
    markJourney('check')
    markJourney('preview')
    expect(readJourney()).toEqual(['check', 'preview'])
  })
})
