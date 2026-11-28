/**
 * JoinBlaket: how big a CoinJoin the current orderbook can fill.
 *
 * In a CoinJoin every maker adds an output of the same size as the taker's,
 * so each chosen maker has to cover the whole amount on its own: liquidity does
 * not add up across makers. With makers offering up to 25M, 25M and 50M sats the
 * largest CoinJoin is 50M with 1 maker, 25M with 2 and 25M with 3.
 *
 * JoinBlaket takers run with bondless_makers_allowance=0, i.e. they only pick
 * makers with a fidelity bond, so makers without one are not counted.
 */
import type { OrderbookOffer } from '@/lib/api/orderbook'

export interface MakerOfferRange {
  counterparty: string
  minsize: number
  maxsize: number
  bondValue: number
}

export const fromOrderbookOffer = (offer: OrderbookOffer): MakerOfferRange => ({
  counterparty: offer.counterparty,
  minsize: Number(offer.minsize ?? 0),
  maxsize: Number(offer.maxsize ?? 0),
  bondValue: Number(offer.fidelity_bond_value ?? 0),
})

const isUsable = (offer: MakerOfferRange) => offer.bondValue > 0 && Number.isFinite(offer.maxsize) && offer.maxsize > 0

/** Number of distinct makers with a fidelity bond in the given offers. */
export const countBondedMakers = (offers: MakerOfferRange[]): number =>
  new Set(offers.filter((it) => isUsable(it)).map((it) => it.counterparty)).size

/**
 * The largest amount that `makers` different bonded makers can all take
 * (some offer of each one has minsize <= amount <= maxsize), or `undefined`
 * when there are not that many bonded makers. Usually this is simply the
 * k-th largest per-maker max size.
 */
export const maxCoinjoinForMakers = (offers: MakerOfferRange[], makers: number): number | undefined => {
  if (!Number.isInteger(makers) || makers < 1) return undefined
  const usable = offers.filter((it) => isUsable(it))
  // eslint-disable-next-line unicorn/no-array-sort -- toSorted() not supported in target browsers
  const candidates = [...new Set(usable.map((it) => it.maxsize))].sort((a, b) => b - a)

  for (const amount of candidates) {
    const covering = new Set(
      usable.filter((it) => it.minsize <= amount && amount <= it.maxsize).map((it) => it.counterparty),
    )
    if (covering.size >= makers) return amount
  }
  return undefined
}

/** Above this many parts {@link splitIntoCoinjoins} gives up (returns []). */
export const MAX_SPLIT_PARTS = 100

/**
 * Greedy split of `amount` into CoinJoins of at most `max` sats each:
 * 75M with a 25M limit becomes [25M, 25M, 25M].
 */
export const splitIntoCoinjoins = (amount: number, max: number): number[] => {
  if (!(max > 0) || !(amount > 0)) return []
  if (Math.ceil(amount / max) > MAX_SPLIT_PARTS) return []
  const parts: number[] = []
  let remaining = Math.floor(amount)
  while (remaining > 0) {
    const part = Math.min(remaining, max)
    parts.push(part)
    remaining -= part
  }
  return parts
}
