import { describe, expect, it } from 'vitest'
import {
  countBondedMakers,
  fromOrderbookOffer,
  MAX_SPLIT_PARTS,
  maxCoinjoinForMakers,
  splitIntoCoinjoins,
  type MakerOfferRange,
} from './makerLiquidity'

const range = (counterparty: string, maxsize: number, bondValue = 1, minsize = 27_300): MakerOfferRange => ({
  counterparty,
  minsize,
  maxsize,
  bondValue,
})

describe('maxCoinjoinForMakers', () => {
  // each maker must cover the whole amount alone: 25M, 25M, 50M
  const offers = [range('a', 25_000_000), range('b', 25_000_000), range('c', 50_000_000)]

  it('is the k-th largest per-maker max size', () => {
    expect(maxCoinjoinForMakers(offers, 1)).toBe(50_000_000)
    expect(maxCoinjoinForMakers(offers, 2)).toBe(25_000_000)
    expect(maxCoinjoinForMakers(offers, 3)).toBe(25_000_000)
  })

  it('is undefined when there are fewer bonded makers than asked for', () => {
    expect(maxCoinjoinForMakers(offers, 4)).toBeUndefined()
    expect(maxCoinjoinForMakers([], 1)).toBeUndefined()
    expect(maxCoinjoinForMakers(offers, 0)).toBeUndefined()
  })

  it('ignores makers without a fidelity bond', () => {
    const withUnbonded = [...offers, range('big-unbonded', 900_000_000, 0)]
    expect(maxCoinjoinForMakers(withUnbonded, 1)).toBe(50_000_000)
    expect(maxCoinjoinForMakers(withUnbonded, 4)).toBeUndefined()
    expect(countBondedMakers(withUnbonded)).toBe(3)
  })

  it('counts a maker with several offers once, by its largest offer', () => {
    const tiling = [range('a', 1_000_000), range('a', 40_000_000, 1, 1_000_001), range('b', 2_000_000)]
    expect(maxCoinjoinForMakers(tiling, 1)).toBe(40_000_000)
    expect(maxCoinjoinForMakers(tiling, 2)).toBe(2_000_000)
    expect(maxCoinjoinForMakers(tiling, 3)).toBeUndefined()
  })

  it('respects minsize: a maker cannot take an amount below its minimum', () => {
    // b only takes 30M..50M, a at most 10M: no amount suits both
    const offersWithMin = [range('a', 10_000_000), range('b', 50_000_000, 1, 30_000_000)]
    expect(maxCoinjoinForMakers(offersWithMin, 1)).toBe(50_000_000)
    expect(maxCoinjoinForMakers(offersWithMin, 2)).toBeUndefined()
  })

  it('reads orderbook offers', () => {
    expect(
      fromOrderbookOffer({
        counterparty: 'x',
        oid: 0,
        ordertype: 'sw0absoffer',
        minsize: 100,
        maxsize: 200,
        fidelity_bond_value: 3,
      }),
    ).toEqual({ counterparty: 'x', minsize: 100, maxsize: 200, bondValue: 3 })
    expect(fromOrderbookOffer({ counterparty: 'y', oid: 0, ordertype: 'sw0reloffer' }).bondValue).toBe(0)
  })
})

describe('splitIntoCoinjoins', () => {
  it('takes min(remaining, max) until nothing is left', () => {
    expect(splitIntoCoinjoins(75_000_000, 25_000_000)).toEqual([25_000_000, 25_000_000, 25_000_000])
    expect(splitIntoCoinjoins(60_000_000, 25_000_000)).toEqual([25_000_000, 25_000_000, 10_000_000])
    expect(splitIntoCoinjoins(10, 25)).toEqual([10])
  })

  it('gives up on nonsense or too many parts', () => {
    expect(splitIntoCoinjoins(100, 0)).toEqual([])
    expect(splitIntoCoinjoins(0, 100)).toEqual([])
    expect(splitIntoCoinjoins(MAX_SPLIT_PARTS + 1, 1)).toEqual([])
  })
})
