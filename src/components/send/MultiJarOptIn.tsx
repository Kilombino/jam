import { useId } from 'react'
import { AlertTriangleIcon, ListFilterIcon, UndoDotIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Address } from '@/components/ui/jam/Address'
import { Label } from '@/components/ui/label'
import type { Jar } from '@/context/JamWalletInfoContext'
import { formatSats } from '@/lib/utils'
import type { JarIndex } from '@/types/global'
import { type SweepOptions, sweepSelection } from './sweep'

interface MultiJarOptInProps {
  checked: boolean
  disabled?: boolean
  /** A CoinJoin (collaborative send) rather than a direct send: other warning. */
  coinjoin?: boolean
  /** Which coins count (a CoinJoin needs more confirmations). */
  sweepOptions?: SweepOptions
  onCheckedChange: (checked: boolean) => void
  jars: Jar[]
  sourceJarIndex: JarIndex
  /** The other jars ticked besides the source jar. */
  selectedJarIndexes: JarIndex[]
  onSelectedJarIndexesChange: (jarIndexes: JarIndex[]) => void
  /** What the send spends: the coins of the source jar and the ticked jars. */
  coinCount: number
  coinTotal: number
  changeJarName?: string
  /** JoinBlaket: the names of the jars the chosen coins come from. */
  spentJarNames?: string[]
  /** Opens "Select UTXOs" for the coins of the chosen jars (no freezing). */
  onSelectCoins?: () => void
  /** How many eligible coins of the chosen jars are left out. */
  excludedCount?: number
  /**
   * JoinBlaket: coins of two or more jars with an engine that sends the change to
   * jar 0 at a shown address. `undefined` = the older behaviour (`changeJarName`).
   */
  apricotChange?: {
    jarName: string
    address?: string
    loading: boolean
    error: boolean
    /** Sweep: no change at all. */
    sweep: boolean
  }
}

/**
 * JoinBlaket: "Combine coins from several jars" for a direct send or, with an
 * engine that has `xbt_multi_jar_coinjoin`, a CoinJoin. Ticked, the send spends
 * the unfrozen, confirmed coins of the source jar and of the jars ticked here,
 * together (all of them, or the ones picked in "Select UTXOs"); fidelity bonds
 * are never among them. With coins of two or more jars the change goes to jar 0
 * (Apricot), at the full address shown here (`apricotChange`). That links the jars publicly
 * (in a CoinJoin: your inputs; the equal-amount output keeps its privacy), hence
 * the warning.
 */
export const MultiJarOptIn = ({
  checked,
  disabled,
  coinjoin = false,
  sweepOptions = { multiJar: true },
  onCheckedChange,
  jars,
  sourceJarIndex,
  selectedJarIndexes,
  onSelectedJarIndexesChange,
  coinCount,
  coinTotal,
  changeJarName,
  spentJarNames = [],
  onSelectCoins,
  excludedCount = 0,
  apricotChange,
}: MultiJarOptInProps) => {
  const { t } = useTranslation()
  const id = useId()

  return (
    <div className="flex flex-col gap-2" data-testid="multi-jar-opt-in">
      <div className="flex items-start gap-2">
        <Checkbox
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(value) => onCheckedChange(value === true)}
        />
        <Label htmlFor={id} className="leading-snug">
          {t('send.multi_jar.label')}
        </Label>
      </div>
      {checked && (
        <>
          <Alert variant="warning">
            <AlertTriangleIcon />
            <AlertDescription>
              {t(coinjoin ? 'send.multi_jar.warning_coinjoin' : 'send.multi_jar.warning')}
            </AlertDescription>
          </Alert>
          <div className="flex flex-col gap-1">
            <span className="text-sm">{t('send.multi_jar.label_jars')}</span>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {jars
                .filter((jar) => jar.jarIndex !== sourceJarIndex)
                .map((jar) => {
                  const spendable = sweepSelection(jar, sweepOptions)
                  const jarId = `${id}-jar-${jar.jarIndex}`
                  return (
                    <div key={jar.jarIndex} className="flex items-center gap-2">
                      <Checkbox
                        id={jarId}
                        data-testid={`multi-jar-jar-${jar.jarIndex}`}
                        checked={selectedJarIndexes.includes(jar.jarIndex)}
                        disabled={disabled || spendable.ids.length === 0}
                        onCheckedChange={(value) =>
                          onSelectedJarIndexesChange(
                            value === true
                              ? [...selectedJarIndexes.filter((it) => it !== jar.jarIndex), jar.jarIndex]
                              : selectedJarIndexes.filter((it) => it !== jar.jarIndex),
                          )
                        }
                      />
                      <Label htmlFor={jarId} className="font-normal">
                        {jar.name}{' '}
                        <span className="text-muted-foreground text-xs">({formatSats(spendable.amount)})</span>
                      </Label>
                    </div>
                  )
                })}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {coinCount > 0 && (apricotChange !== undefined || changeJarName !== undefined) ? (
              <p className="text-sm font-semibold" data-testid="multi-jar-summary">
                {apricotChange !== undefined
                  ? t(coinjoin ? 'send.multi_jar.summary_jars_coinjoin' : 'send.multi_jar.summary_jars', {
                      coins: coinCount,
                      total: formatSats(coinTotal),
                      jars: spentJarNames.join(' + '),
                    })
                  : t(coinjoin ? 'send.multi_jar.summary_coinjoin' : 'send.multi_jar.summary', {
                      coins: coinCount,
                      total: formatSats(coinTotal),
                      jar: changeJarName,
                    })}
                {excludedCount > 0 && (
                  <span className="text-muted-foreground font-normal" data-testid="multi-jar-excluded">
                    {' '}
                    {t('send.multi_jar.summary_excluded', { count: excludedCount })}
                  </span>
                )}
              </p>
            ) : (
              <span />
            )}
            {onSelectCoins !== undefined && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={onSelectCoins}
                data-testid="multi-jar-select-coins"
              >
                <ListFilterIcon /> {t('send.multi_jar.button_select_coins')}
              </Button>
            )}
          </div>
          {apricotChange !== undefined && coinCount > 0 && (
            <Alert variant={apricotChange.error ? 'destructive' : 'warning'} data-testid="multi-jar-change">
              <UndoDotIcon />
              <AlertDescription className="flex min-w-0 flex-col gap-1">
                {apricotChange.sweep ? (
                  <span data-testid="multi-jar-change-none">{t('send.multi_jar.change_none_sweep')}</span>
                ) : apricotChange.error ? (
                  <span>{t('send.multi_jar.change_address_error', { jar: apricotChange.jarName })}</span>
                ) : (
                  <>
                    <span className="font-semibold">
                      {t(coinjoin ? 'send.multi_jar.change_to_jar_coinjoin' : 'send.multi_jar.change_to_jar', {
                        jar: apricotChange.jarName,
                      })}
                    </span>
                    {apricotChange.address !== undefined ? (
                      <div data-testid="multi-jar-change-address" className="min-w-0">
                        <Address
                          value={apricotChange.address}
                          copyable={true}
                          chunked={false}
                          className="font-mono text-xs break-all sm:text-sm"
                        />
                      </div>
                    ) : (
                      <span className="text-muted-foreground">{t('send.multi_jar.change_address_loading')}</span>
                    )}
                  </>
                )}
              </AlertDescription>
            </Alert>
          )}
        </>
      )}
    </div>
  )
}
