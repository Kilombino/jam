import { useId } from 'react'
import { AlertTriangleIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { formatSats } from '@/lib/utils'

interface Md0MergeOptInProps {
  checked: boolean
  disabled?: boolean
  onCheckedChange: (checked: boolean) => void
  /** The selected coins of jar 0 the CoinJoin would spend together. */
  coinCount: number
  coinTotal: number
  /** Unfrozen coins left out because they have fewer than `minConfirmations`. */
  youngCount: number
  minConfirmations?: number
  /** The engine is older than 0.45.0-xbt2 and keeps the usual jar 0 limit. */
  unsupported?: boolean
}

/**
 * JoinBlaket: "Combine these coins anyway" for a collaborative send from jar 0,
 * offered while jar 0's no-merge rule limits the CoinJoin. Ticked, the CoinJoin
 * spends exactly all the selected coins of jar 0 together (`input_utxos`),
 * whatever the amount; fidelity bonds are never among them.
 */
export const Md0MergeOptIn = ({
  checked,
  disabled,
  onCheckedChange,
  coinCount,
  coinTotal,
  youngCount,
  minConfirmations,
  unsupported,
}: Md0MergeOptInProps) => {
  const { t } = useTranslation()
  const id = useId()

  return (
    <div className="flex flex-col gap-2" data-testid="md0-merge-opt-in">
      <div className="flex items-start gap-2">
        <Checkbox
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(value) => onCheckedChange(value === true)}
        />
        <Label htmlFor={id} className="leading-snug">
          {t('send.max_coinjoin.md0_merge_label')}
        </Label>
      </div>
      <Alert variant="warning">
        <AlertTriangleIcon />
        <AlertDescription>{t('send.max_coinjoin.md0_merge_warning')}</AlertDescription>
      </Alert>
      {checked && !unsupported && (
        <p className="text-sm font-semibold" data-testid="md0-merge-all-coins">
          {t('send.max_coinjoin.md0_merge_all_coins', { coins: coinCount, total: formatSats(coinTotal) })}
        </p>
      )}
      {checked && !unsupported && youngCount > 0 && minConfirmations !== undefined && (
        <p className="text-muted-foreground text-xs" data-testid="md0-merge-young">
          {t('send.max_coinjoin.md0_merge_young', { coins: youngCount, confirmations: minConfirmations })}
        </p>
      )}
      {checked && unsupported && (
        <p className="text-destructive text-sm" role="alert" data-testid="md0-merge-unsupported">
          {t('send.max_coinjoin.md0_merge_unsupported')}
        </p>
      )}
    </div>
  )
}
