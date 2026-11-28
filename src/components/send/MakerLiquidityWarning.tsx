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
 * orderbook can take, and suggest how to split it. Only a warning: the
 * orderbook may be a little stale. Without an orderbook it shows nothing.
 */
export const MakerLiquidityWarning = ({ offers, amount, makers }: MakerLiquidityWarningProps) => {
  const { t } = useTranslation()

  const result = useMemo(() => {
    if (!offers || offers.length === 0 || amount === undefined || !(amount > 0) || makers === undefined) {
      return undefined
    }
    const ranges = offers.map((it) => fromOrderbookOffer(it))
    const max = maxCoinjoinForMakers(ranges, makers)
    if (max === undefined) {
      return { kind: 'not_enough_makers' as const, bonded: countBondedMakers(ranges) }
    }
    if (amount <= max) return undefined
    return { kind: 'too_big' as const, max, parts: splitIntoCoinjoins(amount, max) }
  }, [offers, amount, makers])

  if (!result || makers === undefined) return null

  return (
    <div
      className="inline-flex items-start gap-1 text-sm text-amber-600 dark:text-amber-400"
      role="alert"
      data-testid="maker-liquidity-warning"
    >
      <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
      <div className="flex flex-col gap-0.5">
        {result.kind === 'not_enough_makers' ? (
          <span>{t('send.maker_liquidity.not_enough_makers', { count: makers, bonded: result.bonded })}</span>
        ) : (
          <>
            <span>{t('send.maker_liquidity.too_big', { count: makers, max: formatSats(result.max) })}</span>
            {result.parts.length > 0 && result.parts.length <= MAX_LISTED_PARTS ? (
              <span data-testid="maker-liquidity-split">
                {t('send.maker_liquidity.split', { parts: result.parts.map((it) => formatSats(it)).join(' + ') })}
              </span>
            ) : (
              <span data-testid="maker-liquidity-split">
                {t('send.maker_liquidity.split_many', {
                  count: Math.ceil((amount ?? 0) / result.max),
                  max: formatSats(result.max),
                })}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  )
}
