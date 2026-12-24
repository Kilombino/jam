import { useId } from 'react'
import { AlertTriangleIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Checkbox } from '@/components/ui/checkbox'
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
}

/**
 * JoinBlaket: "Combine coins from several jars" for a direct send or, with an
 * engine that has `xbt_multi_jar_coinjoin`, a CoinJoin. Ticked, the send spends
 * every unfrozen, confirmed coin of the source jar and of the jars ticked here,
 * together; fidelity bonds are never among them. That links the jars publicly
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
          {changeJarName !== undefined && coinCount > 0 && (
            <p className="text-sm font-semibold" data-testid="multi-jar-summary">
              {t(coinjoin ? 'send.multi_jar.summary_coinjoin' : 'send.multi_jar.summary', {
                coins: coinCount,
                total: formatSats(coinTotal),
                jar: changeJarName,
              })}
            </p>
          )}
        </>
      )}
    </div>
  )
}
