import { useMemo, useState, type ComponentProps } from 'react'
import { AlertTriangleIcon, InfoIcon } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { jarBadgeVariant } from '@/components/ui/badge-variants'
import { Balance } from '@/components/ui/jam/Balance'
import type { Jar } from '@/context/JamWalletInfoContext'
import type { Utxo } from '@/hooks/useQueryUtxos'
import type { JamFeeConfigValues } from '@/lib/feeConfig'
import { factorToPercentage } from '@/lib/utils'
import type { WithRequiredProperty } from '@/types/global'
import { DevBadge } from '../dev/DevBadge'
import { Button } from '../ui/button'
import { Card, CardContent, CardHeader } from '../ui/card'
import { Dialog, DialogTitle, DialogContent, DialogDescription, DialogFooter, DialogHeader } from '../ui/dialog'
import { Address } from '../ui/jam/Address'
import { Spinner } from '../ui/spinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { md0MergeInputUtxos, multiJarInputUtxos } from './collaborativeSend'
import { estimateMaxCollaboratorFee, useMiningFeeText, type EstimateMaxCollaboratorFeeResult } from './feeEstimate'
import { unspendableSweepUtxos } from './sweep'
import type { SendFormValues } from './types'

// `txid:vout` shortened to its first and last characters, the full one in the tooltip.
const shortOutpoint = (utxoId: string) => {
  const [txid, vout] = utxoId.split(':')
  return txid.length > 16 ? `${txid.slice(0, 8)}…${txid.slice(-8)}:${vout}` : utxoId
}

const maxCollaboraterFee = (
  feeConfigValues: JamFeeConfigValues,
  values: SendFormValues,
): EstimateMaxCollaboratorFeeResult | undefined => {
  if (!values.isCoinJoin || values.numCollaborators === undefined) {
    return undefined
  }
  const amount = values.amount?.isSweep === true ? values.amount.sweepAmount : values.amount?.amount
  return !amount ? undefined : estimateMaxCollaboratorFee(feeConfigValues, amount, values.numCollaborators)
}

type PaymentConfirmDialogProps = WithRequiredProperty<
  Omit<ComponentProps<typeof Dialog>, 'children'>,
  'open' | 'onOpenChange'
> & {
  onConfirm: (values: SendFormValues) => Promise<void>
  values: SendFormValues
  meta: {
    feeConfigValues: JamFeeConfigValues
    availableUtxos?: Utxo[]
    sourceJar: Jar
    destinationJar?: Jar
    // JoinBlaket: the recipient is an address of the source jar (allowed, with a warning)
    destinationInSourceJar?: boolean
    // JoinBlaket: every jar of the wallet, to show the coins of a multi-jar send
    jars?: Jar[]
    /**
     * JoinBlaket: a send with coins of several jars whose change goes to jar 0 at
     * `values.multiJarChangeAddress`. `amount` = the engine's preview (direct
     * send); `mismatch` = the preview would pay another address (never confirm).
     */
    multiJarChange?: {
      jar: Jar
      amount?: number
      loading?: boolean
      mismatch?: boolean
    }
  }
  debug?: boolean
}

export default function PaymentConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  values,
  meta,
  debug,
  ...dialogProps
}: PaymentConfirmDialogProps) {
  const { t } = useTranslation()

  const [isConfirming, setIsConfirming] = useState(false)

  const estimatedMaxCollaboratorFee = useMemo(() => {
    return maxCollaboraterFee(meta.feeConfigValues, values)
  }, [values, meta.feeConfigValues])

  // The utxos pinned when "Sweep" was clicked, resolved back to the jar entries
  // so they can be shown with address and value. An id without a match is still
  // listed, since it is part of what gets spent either way.
  // JoinBlaket: with "Combine these coins anyway", the jar 0 coins spent together.
  // Resolved against every coin of the source jar, so that a coin frozen since is
  // shown as such (the engine would refuse it) instead of as a bare `txid:vout`.
  const md0MergeIds = useMemo(() => md0MergeInputUtxos(values), [values])
  const multiJarIds = useMemo(() => multiJarInputUtxos(values), [values])
  const sweepUtxos = useMemo(() => {
    const ids = values.amount?.isSweep === true ? values.amount.sweepUtxos : (multiJarIds ?? md0MergeIds)
    if (ids === undefined) return []
    const lookupJars = multiJarIds !== undefined ? (meta.jars ?? [meta.sourceJar]) : [meta.sourceJar]
    const jarByUtxo = new Map<string, Jar>(
      lookupJars.flatMap((jar) => jar.utxos.map((utxo) => [utxo.utxo, jar] as const)),
    )
    const utxosById = new Map<string, Utxo>(
      [...lookupJars.flatMap((jar) => jar.utxos), ...(meta.availableUtxos ?? [])].map((utxo) => [utxo.utxo, utxo]),
    )
    const unspendable = new Set(unspendableSweepUtxos(lookupJars, ids, { multiJar: multiJarIds !== undefined }))
    return ids.map((utxoId) => ({
      utxoId,
      utxo: utxosById.get(utxoId),
      jar: multiJarIds !== undefined ? jarByUtxo.get(utxoId) : undefined,
      unspendable: unspendable.has(utxoId),
    }))
  }, [values.amount, md0MergeIds, multiJarIds, meta.availableUtxos, meta.sourceJar, meta.jars])
  const multiJarNames = useMemo(() => {
    if (multiJarIds === undefined) return []
    const used = new Set(sweepUtxos.flatMap((it) => (it.jar ? [it.jar.jarIndex] : [])))
    return (meta.jars ?? []).filter((jar) => used.has(jar.jarIndex)).map((jar) => jar.name)
  }, [multiJarIds, sweepUtxos, meta.jars])
  const unspendableCount = sweepUtxos.filter((it) => it.unspendable).length
  const changeAddress = multiJarIds !== undefined ? values.multiJarChangeAddress : undefined
  const changeMismatch = meta.multiJarChange?.mismatch === true

  const miningFeeText = useMiningFeeText({
    feeConfigValues: {
      txFeeFactor: meta.feeConfigValues.txFeeFactor || 0,
      txFee: {
        txFeeUnit: values.txFee.txFeeUnit,
        txFeeInBlocks: values.txFee.txFeeInBlocks,
        txFeeInSatsPerVbyte: values.txFee.txFeeInSatsPerVbyte,
      },
    },
    t,
  })

  const handleClose = () => {
    onOpenChange(false)
  }

  const confirm = async () => {
    setIsConfirming(true)
    try {
      await onConfirm(values)
    } finally {
      setIsConfirming(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleClose} {...dialogProps}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center justify-center gap-2 text-center font-semibold">
            {t('send.confirm_send_modal.title')}
          </DialogTitle>
          <DialogDescription className="text-center">
            {values.isCoinJoin === true ? (
              <span className="text-brand-success/80 font-semibold">
                {t('send.confirm_send_modal.text_collaborative_tx_enabled')}
              </span>
            ) : (
              <span className="text-destructive font-semibold">
                {t('send.confirm_send_modal.text_collaborative_tx_disabled')}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        {meta.destinationInSourceJar === true && (
          <Alert variant="warning" data-testid="confirm-destination-in-source-jar">
            <AlertTriangleIcon />
            <AlertDescription>{t('send.confirm_send_modal.text_destination_in_source_jar')}</AlertDescription>
          </Alert>
        )}
        {unspendableCount > 0 && (
          <Alert variant="destructive" data-testid="confirm-coins-changed">
            <AlertTriangleIcon />
            <AlertDescription>
              {t('send.confirm_send_modal.text_coins_changed', { count: unspendableCount })}
            </AlertDescription>
          </Alert>
        )}
        {multiJarIds !== undefined && (
          <Alert variant="warning" data-testid="confirm-multi-jar">
            <AlertTriangleIcon />
            <AlertDescription>
              {t(
                values.isCoinJoin === true
                  ? 'send.confirm_send_modal.text_multi_jar_coinjoin'
                  : 'send.confirm_send_modal.text_multi_jar',
                { jars: multiJarNames.join(', ') },
              )}
            </AlertDescription>
          </Alert>
        )}
        {md0MergeIds !== undefined && (
          <Alert variant="warning" data-testid="confirm-md0-merge">
            <AlertTriangleIcon />
            <AlertDescription>{t('send.confirm_send_modal.text_md0_merge')}</AlertDescription>
          </Alert>
        )}

        <div className="grid grid-cols-1 gap-x-4 gap-y-1 md:grid-cols-5">
          <div className="col-span-1 font-semibold md:text-right">{t('send.confirm_send_modal.label_source_jar')}</div>
          <div className="col-span-4">
            <Badge variant={jarBadgeVariant(meta.sourceJar.jarIndex)}>
              {meta.sourceJar.name} <span>#{meta.sourceJar.jarIndex}</span>
            </Badge>
          </div>

          <div className="col-span-1 font-semibold md:text-right">{t('send.confirm_send_modal.label_recipient')}</div>
          <div className="col-span-4 flex flex-col">
            {meta.destinationJar !== undefined ? (
              <>
                <div>
                  <Badge variant={jarBadgeVariant(meta.destinationJar.jarIndex)}>
                    {meta.destinationJar.name} <span>#{meta.destinationJar.jarIndex}</span>
                  </Badge>
                </div>
                <Address
                  className="text-muted-foreground text-xs"
                  value={values.destination?.address ?? ''}
                  copyable={true}
                />
              </>
            ) : (
              <Address value={values.destination?.address ?? ''} copyable={true} />
            )}
          </div>

          <div className="col-span-1 font-semibold md:text-right">{t('send.confirm_send_modal.label_amount')}</div>
          <div className="col-span-4 flex flex-wrap items-center gap-1">
            {values.amount?.isSweep ? (
              <>
                <Trans i18nKey="send.confirm_send_modal.text_sweep_balance">
                  Sweep
                  <Balance valueString={String(values.amount?.sweepAmount)} />
                </Trans>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <InfoIcon className="size-4 cursor-help" />
                  </TooltipTrigger>
                  <TooltipContent>{t('send.confirm_send_modal.text_sweep_info_popover')}</TooltipContent>
                </Tooltip>
              </>
            ) : (
              <Balance valueString={String(values.amount?.amount)} />
            )}
          </div>
          {sweepUtxos.length > 0 && (
            <>
              <div className="col-span-1 font-semibold md:text-right">
                {t('send.confirm_send_modal.label_coins_spent', { count: sweepUtxos.length })}
              </div>
              <div className="col-span-4 flex flex-col gap-1" data-testid="confirm-coins-spent">
                {sweepUtxos.map(({ utxoId, utxo, jar, unspendable }) => (
                  <div key={utxoId} className="flex flex-wrap items-center gap-x-2 gap-y-0">
                    {jar !== undefined && (
                      <Badge variant={jarBadgeVariant(jar.jarIndex)} data-testid="confirm-coin-jar">
                        {jar.name}
                      </Badge>
                    )}
                    <span className="text-muted-foreground font-mono text-xs" title={utxoId}>
                      {shortOutpoint(utxoId)}
                    </span>
                    {utxo !== undefined && (
                      <>
                        <Address className="text-muted-foreground text-xs" value={utxo.address} />
                        <Balance valueString={String(utxo.value)} />
                      </>
                    )}
                    {unspendable && (
                      <Badge variant="destructive" data-testid="confirm-coin-unspendable">
                        {t('send.confirm_send_modal.text_coin_not_spendable')}
                      </Badge>
                    )}
                  </div>
                ))}
                <span className="text-muted-foreground text-xs">
                  {t('send.confirm_send_modal.text_coins_spent_hint')}
                </span>
              </div>
            </>
          )}

          {meta.multiJarChange !== undefined && changeAddress !== undefined && (
            <>
              <div className="col-span-1 font-semibold md:text-right">{t('send.confirm_send_modal.label_change')}</div>
              <div className="col-span-4 flex min-w-0 flex-col gap-1" data-testid="confirm-change">
                {values.amount?.isSweep === true ? (
                  <span data-testid="confirm-change-none">{t('send.confirm_send_modal.text_change_none_sweep')}</span>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={jarBadgeVariant(meta.multiJarChange.jar.jarIndex)}>
                        {meta.multiJarChange.jar.name} <span>#{meta.multiJarChange.jar.jarIndex}</span>
                      </Badge>
                      {meta.multiJarChange.amount !== undefined ? (
                        <span className="flex items-center gap-1" data-testid="confirm-change-amount">
                          &asymp; <Balance valueString={String(meta.multiJarChange.amount)} showBalance={true} />
                        </span>
                      ) : meta.multiJarChange.loading === true ? (
                        <Spinner className="size-4" />
                      ) : null}
                    </div>
                    <div data-testid="confirm-change-address" className="min-w-0">
                      <Address value={changeAddress} copyable={true} chunked={false} className="text-xs sm:text-sm" />
                    </div>
                    <span className="text-muted-foreground text-xs">
                      {t(
                        values.isCoinJoin === true
                          ? 'send.confirm_send_modal.text_change_apricot_coinjoin'
                          : 'send.confirm_send_modal.text_change_apricot',
                        { jar: meta.multiJarChange.jar.name },
                      )}
                    </span>
                    {changeMismatch && (
                      <Badge variant="destructive" data-testid="confirm-change-mismatch">
                        {t('send.confirm_send_modal.text_change_mismatch')}
                      </Badge>
                    )}
                  </>
                )}
              </div>
            </>
          )}

          {values.numCollaborators !== undefined && (
            <>
              <div className="col-span-1 font-semibold md:text-right">
                {t('send.confirm_send_modal.label_num_collaborators')}
              </div>
              <div className="col-span-4">{values.numCollaborators}</div>
            </>
          )}

          {estimatedMaxCollaboratorFee !== undefined && (
            <>
              <div className="col-span-1 font-semibold md:text-right">
                {t('send.confirm_send_modal.label_estimated_max_collaborator_fee')}
              </div>

              <div className="col-span-4 flex flex-wrap items-center gap-1">
                &le;
                <Balance valueString={String(estimatedMaxCollaboratorFee.maxFee)} showBalance={true} />
                <span className="text-muted-foreground text-xs">
                  ({factorToPercentage(estimatedMaxCollaboratorFee.fractionOfAmount)}%)
                </span>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <InfoIcon className="size-4 cursor-help" />
                  </TooltipTrigger>
                  <TooltipContent>
                    {t('send.confirm_send_modal.text_estimated_max_collaborator_fee_info_popover')}
                  </TooltipContent>
                </Tooltip>
              </div>
            </>
          )}

          {miningFeeText && (
            <>
              <div className="col-span-1 font-semibold md:text-right">
                {t('send.confirm_send_modal.label_miner_fee')}
              </div>
              <div className="col-span-4">{miningFeeText}</div>
            </>
          )}
        </div>

        {debug && (
          <Card className="mt-8 max-h-[200px] overflow-scroll">
            <CardHeader className="grid">
              <DevBadge className="justify-self-end" />
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <div className="overflow-scroll">
                <code className="text-destructive">values:</code>
                <pre className="text-xs">{JSON.stringify(values, null, 2)}</pre>
              </div>
              <div className="overflow-scroll">
                <code className="text-destructive">meta:</code>
                <pre className="text-xs">{JSON.stringify(meta, null, 2)}</pre>
              </div>
            </CardContent>
          </Card>
        )}

        <DialogFooter className="gap-3 sm:justify-center">
          <Button className="min-h-12 flex-1 text-base" variant="outline" size="xxl" onClick={handleClose}>
            {t('modal.confirm_button_reject')}
          </Button>
          <Button
            className="min-h-12 flex-1 text-base"
            size="xxl"
            onClick={() => void confirm()}
            disabled={isConfirming || unspendableCount > 0 || changeMismatch}
          >
            {isConfirming ? (
              <>
                <Spinner className="motion-reduce:hidden" />
                {t('modal.confirm_button_accept')}
              </>
            ) : (
              <>{t('modal.confirm_button_accept')}</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
