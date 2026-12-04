import { beforeEach, describe, expect, it } from 'vitest'
import { journeyDoneUpTo, journeyKey, markJourney, readEarlierJourney, readJourney, readSessionJourney } from './journeyProgress'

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

  it('keeps journey and checks isolated per account', () => {
    const a = 'acct-a'
    const b = 'acct-b'
    markJourney('check', a)
    markJourney('preview', a)
    markJourney('pay', b)
    expect(readJourney(a)).toEqual(['check', 'preview'])
    expect(readJourney(b)).toEqual(['pay'])
    expect(readJourney()).toEqual([])
    expect(journeyKey(a)).toBe('po.dash.journey:acct-a')
  })

  it('labels past-session steps as earlier on this account', () => {
    const acct = 'acct-a'
    localStorage.setItem('po.dash.journey:acct-a', JSON.stringify(['check', 'preview', 'pay']))
    expect(readEarlierJourney(acct)).toEqual(['check', 'preview', 'pay'])
    expect(readSessionJourney(acct)).toEqual([])
    markJourney('receipt', acct)
    expect(readSessionJourney(acct)).toEqual(['receipt'])
    expect(readEarlierJourney(acct)).toEqual(['check', 'preview', 'pay'])
    expect(readJourney(acct)).toEqual(['check', 'preview', 'pay', 'receipt'])
  })

  it('marking earlier does not count as this session', () => {
    markJourney('pay', 'acct-a', { earlier: true })
    expect(readJourney('acct-a')).toEqual(['pay'])
    expect(readSessionJourney('acct-a')).toEqual([])
    expect(readEarlierJourney('acct-a')).toEqual(['pay'])
  })
})
