import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { jarBadgeVariant } from '@/components/ui/badge-variants'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Address } from '@/components/ui/jam/Address'
import type { Jar } from '@/context/JamWalletInfoContext'
import { formatSats } from '@/lib/utils'
import { multiJarCoinBlock, type SweepOptions } from './sweep'

export interface MultiJarUtxoDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The jars of the send (source jar and the ticked ones). */
  jars: Jar[]
  sweepOptions: SweepOptions
  /** Coins currently left out (`txid:vout`). */
  excludedIds: string[]
  onApply: (excludedIds: string[]) => void
}

/**
 * JoinBlaket: "Select UTXOs" for a send with coins of several jars. Lists the
 * coins of every chosen jar, grouped by jar, and lets the user pick which ones
 * the send spends (to consolidate only some, e.g. the smallest ones). Nothing is
 * frozen or unfrozen: the picked coins go to the engine as `input_utxos`.
 * Frozen coins, fidelity bonds and coins without enough confirmations are listed
 * but cannot be picked.
 */
export const MultiJarUtxoDialog = ({ open, onOpenChange, ...props }: MultiJarUtxoDialogProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex max-h-[90vh] max-w-3xl flex-col overflow-hidden" data-testid="multi-jar-utxo-dialog">
      {/* mounted on open: the picks start from the send's current selection */}
      {open && <MultiJarUtxoDialogBody onClose={() => onOpenChange(false)} {...props} />}
    </DialogContent>
  </Dialog>
)

const MultiJarUtxoDialogBody = ({
  jars,
  sweepOptions,
  excludedIds,
  onApply,
  onClose,
}: Omit<MultiJarUtxoDialogProps, 'open' | 'onOpenChange'> & { onClose: () => void }) => {
  const { t } = useTranslation()
  const ordered = useMemo(() => jars.toSorted((a, b) => a.jarIndex - b.jarIndex), [jars])
  const eligibleIds = useMemo(
    () =>
      ordered.flatMap((jar) =>
        jar.utxos.filter((utxo) => multiJarCoinBlock(utxo, sweepOptions) === undefined).map((utxo) => utxo.utxo),
      ),
    [ordered, sweepOptions],
  )
  const [picked, setPicked] = useState<Set<string>>(() => {
    const excluded = new Set(excludedIds)
    return new Set(eligibleIds.filter((id) => !excluded.has(id)))
  })

  const pickedCoins = ordered.flatMap((jar) => jar.utxos.filter((utxo) => picked.has(utxo.utxo)))
  const pickedTotal = pickedCoins.reduce((sum, utxo) => sum + utxo.value, 0)
  const pickedJars = ordered.filter((jar) => jar.utxos.some((utxo) => picked.has(utxo.utxo)))

  const toggle = (id: string, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  const setJar = (jar: Jar, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current)
      for (const utxo of jar.utxos) {
        if (multiJarCoinBlock(utxo, sweepOptions) !== undefined) continue
        if (on) next.add(utxo.utxo)
        else next.delete(utxo.utxo)
      }
      return next
    })

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('send.multi_jar.coins_dialog_title')}</DialogTitle>
        <DialogDescription>{t('send.multi_jar.coins_dialog_subtitle')}</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
        {ordered.map((jar) => {
          const eligible = jar.utxos.filter((utxo) => multiJarCoinBlock(utxo, sweepOptions) === undefined)
          const jarPicked = eligible.filter((utxo) => picked.has(utxo.utxo))
          return (
            <section
              key={jar.jarIndex}
              className="rounded-lg border"
              data-testid={`multi-jar-utxo-jar-${jar.jarIndex}`}
            >
              <div className="bg-muted/50 flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="flex items-center gap-2">
                  <Badge variant={jarBadgeVariant(jar.jarIndex)}>
                    {jar.name} <span className="text-xs">#{jar.jarIndex}</span>
                  </Badge>
                  <span className="text-muted-foreground text-sm">
                    {t('send.multi_jar.coins_dialog_jar_summary', {
                      picked: jarPicked.length,
                      eligible: eligible.length,
                      total: formatSats(jarPicked.reduce((sum, utxo) => sum + utxo.value, 0)),
                    })}
                  </span>
                </div>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={eligible.length === 0}
                    onClick={() => setJar(jar, true)}
                  >
                    {t('send.multi_jar.coins_dialog_all')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={jarPicked.length === 0}
                    onClick={() => setJar(jar, false)}
                  >
                    {t('send.multi_jar.coins_dialog_none')}
                  </Button>
                </div>
              </div>
              <ul className="divide-y">
                {jar.utxos
                  .toSorted((a, b) => a.value - b.value)
                  .map((utxo) => {
                    const block = multiJarCoinBlock(utxo, sweepOptions)
                    const id = `multi-jar-utxo-${utxo.utxo}`
                    return (
                      <li key={utxo.utxo} className="flex items-center gap-3 px-3 py-2">
                        <Checkbox
                          id={id}
                          data-testid="multi-jar-utxo-checkbox"
                          data-utxo={utxo.utxo}
                          checked={block === undefined && picked.has(utxo.utxo)}
                          disabled={block !== undefined}
                          onCheckedChange={(value) => toggle(utxo.utxo, value === true)}
                        />
                        <label
                          htmlFor={id}
                          className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-3"
                        >
                          <span className="font-mono text-sm font-semibold whitespace-nowrap">
                            {formatSats(utxo.value)} sats
                          </span>
                          <Address
                            value={utxo.address}
                            copyable={false}
                            className="text-muted-foreground truncate text-xs"
                          />
                          <span className="text-muted-foreground text-xs whitespace-nowrap">
                            {t('send.multi_jar.coins_dialog_confirmations', { confs: utxo.confirmations })}
                          </span>
                        </label>
                        {block !== undefined && (
                          <Badge variant="outline" className="shrink-0">
                            {t(`send.multi_jar.coin_block_${block}`)}
                          </Badge>
                        )}
                      </li>
                    )
                  })}
              </ul>
            </section>
          )
        })}
      </div>
      <DialogFooter className="shrink-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-sm font-semibold" data-testid="multi-jar-utxo-dialog-total">
          {t('send.multi_jar.coins_dialog_total', {
            coins: pickedCoins.length,
            total: formatSats(pickedTotal),
            jars: pickedJars.length,
          })}
        </span>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('modal.confirm_button_reject')}
          </Button>
          <Button
            type="button"
            data-testid="multi-jar-utxo-dialog-apply"
            disabled={pickedCoins.length === 0}
            onClick={() => {
              onApply(eligibleIds.filter((id) => !picked.has(id)))
              onClose()
            }}
          >
            {t('modal.confirm_button_accept')}
          </Button>
        </div>
      </DialogFooter>
    </>
  )
}
