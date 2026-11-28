import { useMemo } from 'react'
import { AlertTriangleIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { OrderbookOffer } from '@/lib/api/orderbook'
import { countBondedMakers, fromOrderbookOffer, maxCoinjoinForMakers, splitIntoCoinjoins } from '@/lib/makerLiquidity'
import { formatSats } from '@/lib/utils'

/** Up to this many parts the split is spelled out ("50,000,000 + 25,000,000"). */
const MAX_LISTED_PARTS = 4

interface MakerLiquidityWarningProps {
  offers?: OrderbookOffer[]
  amount?: number
  makers?: number
}

/**
 * JoinBlaket: every maker in a CoinJoin must cover the whole amount alone, so
 * warn when the amount is above what `makers` bonded makers in the current
 * orderbook can take, and suggest how to split it. With fewer bonded makers
 * than `makers` the CoinJoin goes ahead with all of them (at most), so say so
 * and check the amount against that many. Only a warning: the
 * orderbook may be a little stale. Without an orderbook it shows nothing.
 */
export const MakerLiquidityWarning = ({ offers, amount, makers }: MakerLiquidityWarningProps) => {
  const { t } = useTranslation()

  const result = useMemo(() => {
    if (!offers || offers.length === 0 || amount === undefined || !(amount > 0) || makers === undefined) {
      return undefined
    }
    const ranges = offers.map((it) => fromOrderbookOffer(it))
    const bonded = countBondedMakers(ranges)
    // only bonded makers are picked: with none the CoinJoin fails
    if (bonded === 0) return { kind: 'no_bonded_makers' as const }

    // takers go on with fewer makers than asked for (down to minimum_makers=1),
    // so with fewer bonded makers the CoinJoin uses at most that many
    const fewerMakers = bonded < makers
    const effectiveMakers = fewerMakers ? bonded : makers
    const max = maxCoinjoinForMakers(ranges, effectiveMakers)
    const tooBig = max !== undefined && amount > max ? { max, parts: splitIntoCoinjoins(amount, max) } : undefined

    if (!fewerMakers && !tooBig) return undefined
    return { kind: 'liquidity' as const, fewerMakers, effectiveMakers, tooBig }
  }, [offers, amount, makers])

  if (!result || amount === undefined) return null

  return (
    <div
      className="inline-flex items-start gap-1 text-sm text-amber-600 dark:text-amber-400"
      role="alert"
      data-testid="maker-liquidity-warning"
    >
      <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
      <div className="flex flex-col gap-0.5">
        {result.kind === 'no_bonded_makers' ? (
          <span>{t('send.maker_liquidity.no_bonded_makers')}</span>
        ) : (
          <>
            {result.fewerMakers && (
              <span data-testid="maker-liquidity-fewer">
                {t('send.maker_liquidity.fewer_makers', { count: result.effectiveMakers })}
              </span>
            )}
            {result.tooBig && (
              <>
                <span>
                  {t('send.maker_liquidity.too_big', {
                    count: result.effectiveMakers,
                    max: formatSats(result.tooBig.max),
                  })}
                </span>
                {result.tooBig.parts.length > 0 && result.tooBig.parts.length <= MAX_LISTED_PARTS ? (
                  <span data-testid="maker-liquidity-split">
                    {t('send.maker_liquidity.split', {
                      parts: result.tooBig.parts.map((it) => formatSats(it)).join(' + '),
                    })}
                  </span>
                ) : (
                  <span data-testid="maker-liquidity-split">
                    {t('send.maker_liquidity.split_many', {
                      count: Math.ceil(amount / result.tooBig.max),
                      max: formatSats(result.tooBig.max),
                    })}
                  </span>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
