import { describe, expect, it } from 'vitest'
import { hex, sha256, unhex, utf8 } from './sha256'
import { adrs, digits, F, foldPath, authPath, leafHash, pkFromSig, skElem, TEST_KEY, testTree, wotsSign, bytesEqual } from './wots'

describe('CPQR-1 in the browser (spec §8 vectors)', () => {
  it('sha256 matches FIPS 180-4', () => {
    expect(hex(sha256(utf8('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(hex(sha256(new Uint8Array(0)))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(hex(sha256(utf8('a'.repeat(1000))))).toBe('41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3')
  })
  it('adrs, sk, F, leaf hash and root', () => {
    expect(hex(adrs(0, 5, 2, 3))).toBe('00000000000000050000000200000003')
    const sk0 = skElem(TEST_KEY.skSeed, 5, 0)
    expect(hex(sk0)).toBe('4cde6e10a71f774d03924f57062b8e086536886e24628873b0eea5b7327bb896')
    expect(hex(F(TEST_KEY.seed, adrs(0, 5, 0, 0), sk0))).toBe('728bb579191cdffb7d66edd42c50715d4c1ce81b31f84d86afa90539b48bcaa9')
    const t = testTree()
    expect(hex(t.pks[5][0])).toBe('6613f0f71154b02b2fb5ddb8e1f03e4b81cd9351c5505aec26e4f48247c805d2')
    expect(hex(t.levels[0][5])).toBe('cd227072669777e1b5bb229008c85179f969f63585035434a754c6b51b6362bb')
    expect(hex(t.levels[3][0])).toBe(TEST_KEY.root)
  })
  it('digits of the spec release digest', () => {
    const d = unhex('08ba119e56b3ab901064cd25c197cdbdbd628fa97fe68e8c48dcfc545fb27d2a')
    expect(digits(d).join(',')).toBe('0,8,11,10,1,1,9,14,5,6,11,3,10,11,9,0,1,0,6,4,12,13,2,5,12,1,9,7,12,13,11,13,11,13,6,2,8,15,10,9,7,15,14,6,8,14,8,12,4,8,13,12,15,12,5,4,5,15,11,2,7,13,2,10,1,11,2')
  })
  it('sign then verify folds to the root; a changed message does not', () => {
    const t = testTree()
    const d = sha256(utf8('pay devmo 0.01 CCD'))
    const sig = wotsSign(TEST_KEY.skSeed, TEST_KEY.seed, 5, d)
    const pk = pkFromSig(TEST_KEY.seed, 5, d, sig)
    const nodes = foldPath(TEST_KEY.seed, 5, leafHash(TEST_KEY.seed, 5, pk), authPath(t.levels, 5))
    expect(hex(nodes[nodes.length - 1])).toBe(TEST_KEY.root)
    const d2 = sha256(utf8('pay mallory 0.01 CCD'))
    const pk2 = pkFromSig(TEST_KEY.seed, 5, d2, sig)
    expect(bytesEqual(leafHash(TEST_KEY.seed, 5, pk2), t.levels[0][5])).toBe(false)
  })
})
