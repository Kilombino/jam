import { useCallback, useEffect, useMemo, useState, type ComponentProps } from 'react'
import { yupResolver } from '@hookform/resolvers/yup'
import { getaddress } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { getAddressInfo, Network } from 'bitcoin-address-validation'
import type { AddressInfo } from 'bitcoin-address-validation'
import { AlertTriangleIcon, BrushCleaningIcon, MilkIcon, ScanQrCodeIcon, XIcon } from 'lucide-react'
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form'
import type { FieldErrors, Resolver, SubmitHandler } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import QrScannerDialog from '@/components/ui/QrScannerDialog'
import { Balance } from '@/components/ui/jam/Balance'
import { MAX_NUM_COLLABORATORS } from '@/constants/jam'
import { JM_MINIMUM_MAKERS_DEFAULT, JM_TAKER_UTXO_AGE } from '@/constants/jm'
import { useDetectNetwork, type AddressSummary, type Jar } from '@/context/JamWalletInfoContext'
import { useApiClient } from '@/hooks/useApiClient'
import { useMultiJarChangeAddress } from '@/hooks/useMultiJarChange'
import { useQueryOrderbook } from '@/hooks/useQueryOrderbook'
import { useMaxCoinjoin } from '@/hooks/useTakerOutcome'
import type { BalanceSummary } from '@/lib/balanceSummary'
import { parseBip21Uri, type Bip21ParseResult } from '@/lib/bip21'
import type { JamFeeConfigValues } from '@/lib/feeConfig'
import * as fb from '@/lib/fidelityBondUtils'
import { maxCoinjoinVerdict } from '@/lib/takerOutcome'
import { cn, delayedPromise, factorToPercentage, formatSats, type WalletFileName } from '@/lib/utils'
import type { BitcoinAddress, JarIndex } from '@/types/global'
import { DevBadge } from '../dev/DevBadge'
import { buildSweepPreconditionSummary } from '../sweep/preconditions'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../ui/accordion'
import { Alert, AlertDescription } from '../ui/alert'
import { Badge } from '../ui/badge'
import { jarBadgeVariant } from '../ui/badge-variants'
import { Button } from '../ui/button'
import { ButtonGroup } from '../ui/button-group'
import { Card, CardContent, CardHeader } from '../ui/card'
import { Field, FieldDescription, FieldError, FieldLabel } from '../ui/field'
import { Input } from '../ui/input'
import { inputVariants } from '../ui/input-variants'
import { Address } from '../ui/jam/Address'
import { SatSymbol } from '../ui/jam/CurrencySymbol'
import { OrderbookEmptyAlert } from '../ui/jam/OrderbookEmptyAlert'
import { SelectableJar } from '../ui/jam/SelectableJar'
import { SliderWithInput } from '../ui/jam/SliderWithInput'
import { Spinner } from '../ui/spinner'
import { Switch } from '../ui/switch'
import JarSelectorDialog from './JarSelectorDialog'
import { MakerLiquidityWarning } from './MakerLiquidityWarning'
import { MaxCoinjoinHint } from './MaxCoinjoinHint'
import { Md0MergeOptIn } from './Md0MergeOptIn'
import { MultiJarOptIn } from './MultiJarOptIn'
import { MultiJarUtxoDialog } from './MultiJarUtxoDialog'
import { SatsAmountInput } from './SatsAmountInput'
import { SendCoinjoinPreconditionAlert } from './SendCoinjoinPreconditionAlert'
import {
  createSendFormSchema,
  initialNumberOfCollaborators,
  isDestinationInSourceJar,
  toSendFormDefaultValues,
} from './SendForm.schema'
import { TxFeeForm } from './TxFeeForm'
import { isMd0MergeOptIn, txFeeRequestValue } from './collaborativeSend'
import { estimateMaxCollaboratorFee } from './feeEstimate'
import { MULTI_JAR_CHANGE_JAR, multiJarSelection, sweepSelection } from './sweep'
import type { SendFormValues } from './types'

// JoinBlaket: keep the orderbook behind the maker liquidity warning fresh (see useQueryOrderbook below)
const ORDERBOOK_RETRIES = 2
const ORDERBOOK_RETRY_INTERVAL = 15_000
const ORDERBOOK_REFRESH_INTERVAL = 60_000

type AddressFromJarSelectorDialog = Omit<ComponentProps<typeof JarSelectorDialog>, 'onConfirm'> & {
  walletFileName: WalletFileName
  onError: (error: unknown) => void
  onConfirm: (jar: JarIndex, address: AddressInfo) => void
}

const responsiveSelectionButtonGroupClass =
  'w-full flex-col gap-2 sm:flex-row sm:items-stretch sm:gap-0 [&>*:not(:first-child)]:rounded-l-lg [&>*:not(:first-child)]:border-l [&>*:not(:last-child)]:rounded-r-lg sm:[&>*:not(:first-child)]:rounded-l-none sm:[&>*:not(:first-child)]:border-l-0 sm:[&>*:not(:last-child)]:rounded-r-none'

const AddressFromJarSelectorDialog = ({
  walletFileName,
  onError,
  onConfirm,
  ...dialogProps
}: AddressFromJarSelectorDialog) => {
  const client = useApiClient()

  return (
    <JarSelectorDialog
      {...dialogProps}
      onConfirm={async (selectedJarIndex) => {
        const result = await delayedPromise(210).then(() =>
          getaddress({
            client,
            path: {
              walletname: walletFileName,
              mixdepth: String(selectedJarIndex),
            },
          }),
        )
        if (result.error) {
          onError(result.error)
        } else if (result.data?.address === undefined) {
          // TODO: i18n? does this ever happen?
          onError(new Error('Missing bitcoin address.'))
        } else {
          const addressInfo = getAddressInfo(result.data.address)
          onConfirm(selectedJarIndex, addressInfo)
        }
      }}
    />
  )
}

const FieldPrefixSatSymbol = (
  <SatSymbol
    width={'18px'}
    height={'18px'}
    style={{
      margin: '5px -1px',
    }}
  />
)

interface SendFormProps {
  className?: string
  onSubmit: SubmitHandler<SendFormValues>
  onSourceJarChange?: (jarIndex: JarIndex | undefined) => void
  onSourceJarClicked?: (jarIndex: JarIndex | undefined) => void
  /**
   * JoinBlaket: with coins of several jars, `openMultiJarCoins` is given: "Select
   * UTXOs" then lists the coins of all the chosen jars (no freezing).
   */
  sourceJarLabelButton?: (
    errors?: FieldErrors<{ fromJar: number }>,
    openMultiJarCoins?: () => void,
  ) => React.ReactElement
  minNumberOfCollaborators?: number
  feeConfigValues: JamFeeConfigValues
  walletFileName: WalletFileName
  jars: Jar[]
  walletBalanceSummary: BalanceSummary
  addressSummary: AddressSummary
  disabled?: boolean
  debug?: boolean
  /** JoinBlaket: the engine takes direct sends with coins of several jars (`multi_jar`). */
  multiJarSupported?: boolean
  /** JoinBlaket: the engine takes CoinJoins with coins of several jars (`xbt_multi_jar_coinjoin`). */
  multiJarCoinjoinSupported?: boolean
  /**
   * JoinBlaket: the engine sends the change of a send with coins of several jars
   * to jar 0 at an address shown first (`xbt_multi_jar_change_address`).
   */
  multiJarChangeSupported?: boolean
}

export function SendForm({
  className,
  onSubmit,
  onSourceJarChange,
  onSourceJarClicked,
  sourceJarLabelButton,
  disabled,
  feeConfigValues,
  walletFileName,
  minNumberOfCollaborators = JM_MINIMUM_MAKERS_DEFAULT,
  jars,
  walletBalanceSummary,
  addressSummary,
  debug,
  multiJarSupported = false,
  multiJarCoinjoinSupported = false,
  multiJarChangeSupported = false,
}: SendFormProps) {
  const { t } = useTranslation()

  const [showAddressFromJarSelectorDialog, setShowAddressFromJarSelectorDialog] = useState(false)
  const [showQrScannerDialog, setShowQrScannerDialog] = useState(false)
  const [showMultiJarUtxoDialog, setShowMultiJarUtxoDialog] = useState(false)

  const { network } = useDetectNetwork()

  const schema = useMemo(
    () => createSendFormSchema(jars, addressSummary, minNumberOfCollaborators, network, t),
    [jars, addressSummary, minNumberOfCollaborators, network, t],
  )

  const defaultValues = useMemo<Partial<SendFormValues>>(() => {
    return toSendFormDefaultValues({ minNumberOfCollaborators, feeConfigValues })
  }, [minNumberOfCollaborators, feeConfigValues])

  const { control, register, handleSubmit, formState, setValue, trigger, ...sendFormMethods } = useForm<
    SendFormValues,
    unknown,
    SendFormValues
  >({
    mode: 'onSubmit',
    disabled,
    defaultValues,
    // force type (see https://github.com/react-hook-form/resolvers/issues/807)
    resolver: yupResolver(schema) as Resolver<SendFormValues, unknown, SendFormValues>,
  })
  const { getValues } = sendFormMethods
  const { errors, isValid, isSubmitting } = useMemo(
    () => ({
      errors: formState.errors,
      isValid: formState.isValid,
      isSubmitting: formState.isSubmitting,
    }),
    [formState.errors, formState.isValid, formState.isSubmitting],
  )
  const collapsibleFormElementsValid = useMemo(
    () => [errors.numCollaborators, errors.txFee].every((it) => it === undefined),
    [errors.numCollaborators, errors.txFee],
  )

  const values = useWatch({ control })
  const sourceJarIndex: JarIndex | undefined = useWatch({ control, name: 'source.fromJar' })
  const destinationAddress: BitcoinAddress | undefined = useWatch({ control, name: 'destination.address' })
  const destinationJarIndex: JarIndex | undefined = useWatch({ control, name: 'destination.fromJar' })
  const isSweep = useWatch({ control, name: 'amount.isSweep' })
  const isCoinJoin = useWatch({ control, name: 'isCoinJoin' })
  const collaboratorCount = useWatch({ control, name: 'numCollaborators' })
  const allowMd0Merge = useWatch({ control, name: 'allowMd0Merge' })
  const allowMultiJar = useWatch({ control, name: 'allowMultiJar' })
  const multiJarIndexes = useWatch({ control, name: 'multiJarIndexes' })
  const multiJarExcludedUtxos = useWatch({ control, name: 'multiJarExcludedUtxos' })
  // JoinBlaket: sending to an address of the source jar is allowed, with a warning
  const destinationInSourceJar = useMemo(
    () =>
      isDestinationInSourceJar(addressSummary, {
        source: { fromJar: sourceJarIndex },
        destination: { address: destinationAddress, fromJar: destinationJarIndex },
      }),
    [addressSummary, sourceJarIndex, destinationAddress, destinationJarIndex],
  )

  const {
    hasOrders,
    queryResult: {
      data: orderbookData,
      isLoading: orderbookCheckIsLoading,
      isFetching: orderbookCheckIsFetching,
      isError: orderbookCheckIsError,
      refetch: orderbookRefetch,
    },
  } = useQueryOrderbook({
    // JoinBlaket: the maker liquidity warning needs the orderbook, so one failed request
    // (e.g. jmwalletd answering 502 while the orderbook watcher is still starting) must
    // not leave a collaborative send without it until the page is reloaded.
    retry: ORDERBOOK_RETRIES,
    refetchInterval: (query) =>
      isCoinJoin !== true
        ? false
        : query.state.data === undefined || query.state.status === 'error'
          ? ORDERBOOK_RETRY_INTERVAL
          : ORDERBOOK_REFRESH_INTERVAL,
  })

  const destinationAddressInfo = useMemo(() => {
    try {
      return destinationAddress !== undefined ? getAddressInfo(destinationAddress) : undefined
    } catch (_ignoredOnPurpose) {
      return undefined
    }
  }, [destinationAddress])

  const sourceJar = useMemo(() => {
    if (sourceJarIndex === undefined) return
    return jars.find((it) => it.jarIndex === sourceJarIndex)
  }, [jars, sourceJarIndex])

  useEffect(() => {
    onSourceJarChange?.(sourceJarIndex)
  }, [onSourceJarChange, sourceJarIndex])

  useEffect(() => {
    if (formState.dirtyFields.source?.fromJar) {
      console.debug(
        'Validating `source.fromJar` as wallet balance summary changed (e.g. frozen/unfrozen utxos, new transaction, etc.)',
      )
      void trigger('source.fromJar')
    }
  }, [walletBalanceSummary, trigger, formState.dirtyFields.source?.fromJar])

  const destinationJar = useMemo(() => {
    if (destinationJarIndex === undefined) return
    return jars.find((it) => it.jarIndex === destinationJarIndex)
  }, [jars, destinationJarIndex])

  // JoinBlaket: what "Sweep" spends right now, i.e. every unfrozen coin of the
  // source jar that is not a fidelity bond. While sweeping, the pinned amount and
  // coins follow it: freezing or unfreezing coins (Select UTXOs, jar details) or a
  // new transaction updates them, so they never include a coin frozen since.
  // JoinBlaket: a send can also combine coins of other jars, ticked on purpose: a
  // direct send (engine >= 0.45.0-xbt4) or a CoinJoin (engine >= 0.45.0-xbt5). A
  // CoinJoin needs coins with the taker's confirmations (taker_utxo_age).
  const multiJarOffered =
    sourceJar !== undefined && (isCoinJoin === true ? multiJarCoinjoinSupported : multiJarSupported)
  const multiJarActive = multiJarOffered && allowMultiJar === true
  const multiJarOptions = useMemo(
    () => ({ multiJar: true, minConfirmations: isCoinJoin === true ? JM_TAKER_UTXO_AGE : 1 }),
    [isCoinJoin],
  )
  const multiJarJars = useMemo(() => {
    if (!multiJarActive || sourceJar === undefined) return []
    const extra = jars.filter((jar) => jar.jarIndex !== sourceJar.jarIndex && multiJarIndexes?.includes(jar.jarIndex))
    return [sourceJar, ...extra]
  }, [multiJarActive, sourceJar, jars, multiJarIndexes])
  // JoinBlaket: coin control across the chosen jars ("Select UTXOs" without freezing):
  // every eligible coin is spent except the ones the user left out.
  const currentSweep = useMemo(
    () =>
      multiJarActive
        ? multiJarSelection(multiJarJars, multiJarOptions, multiJarExcludedUtxos)
        : sweepSelection(sourceJar),
    [multiJarActive, multiJarJars, multiJarOptions, multiJarExcludedUtxos, sourceJar],
  )
  const multiJarExcludedCount = useMemo(() => {
    if (!multiJarActive) return 0
    return sweepSelection(multiJarJars, multiJarOptions).ids.length - currentSweep.ids.length
  }, [multiJarActive, multiJarJars, multiJarOptions, currentSweep.ids.length])
  const multiJarIdsKey = multiJarActive ? currentSweep.ids.join(',') : ''
  const multiJarChangeJar = multiJarActive ? currentSweep.jarIndexes[0] : undefined
  // JoinBlaket: coins of two or more jars send their change to jar 0 (Apricot), at the
  // address the engine reserved and this form shows (engine >= 0.45.0-xbt6).
  const multiJarToApricot = multiJarActive && multiJarChangeSupported && currentSweep.jarIndexes.length >= 2
  const jarsCoinsKey = useMemo(
    () => jars.map((jar) => jar.utxos.map((utxo) => `${utxo.utxo}:${utxo.frozen ? 1 : 0}`).join(',')).join('|'),
    [jars],
  )
  const multiJarChangeAddressQuery = useMultiJarChangeAddress(
    walletFileName,
    jarsCoinsKey,
    multiJarToApricot && !disabled,
  )
  const multiJarChangeAddress = multiJarToApricot ? multiJarChangeAddressQuery.data?.address : undefined
  const apricotJar = jars.find((jar) => jar.jarIndex === MULTI_JAR_CHANGE_JAR)
  useEffect(() => {
    setValue('multiJarUtxos', multiJarIdsKey === '' ? undefined : multiJarIdsKey.split(','))
    setValue('multiJarChangeJar', multiJarChangeJar)
    // re-check "amount exceeds balance" against the new set, once an amount was typed
    if (multiJarIdsKey !== '' && getValues('amount.amount') !== undefined) void trigger('amount.amount')
  }, [setValue, getValues, trigger, multiJarIdsKey, multiJarChangeJar])
  useEffect(() => {
    setValue('multiJarChangeAddress', multiJarChangeAddress)
  }, [setValue, multiJarChangeAddress])
  // The opt-in is per send: it goes back off for a CoinJoin or another source jar.
  useEffect(() => {
    setValue('allowMultiJar', false)
    setValue('multiJarIndexes', [])
    setValue('multiJarExcludedUtxos', [])
  }, [setValue, sourceJarIndex, isCoinJoin])
  const currentSweepKey = currentSweep.ids.join(',')
  useEffect(() => {
    if (isSweep !== true) return
    if (currentSweepKey === '') {
      setValue('amount.isSweep', false, { shouldValidate: true })
      setValue('amount.sweepAmount', undefined, { shouldValidate: true })
      setValue('amount.sweepUtxos', undefined, { shouldValidate: true })
      return
    }
    if (getValues('amount.sweepUtxos')?.join(',') !== currentSweepKey) {
      setValue('amount.sweepUtxos', currentSweepKey.split(','), { shouldValidate: true })
    }
    if (getValues('amount.sweepAmount') !== currentSweep.amount) {
      setValue('amount.sweepAmount', currentSweep.amount, { shouldValidate: true })
    }
  }, [isSweep, currentSweepKey, currentSweep.amount, getValues, setValue])

  const coinjoinPreconditionSummary = useMemo(() => {
    if (!sourceJar) return undefined
    return buildSweepPreconditionSummary(sourceJar.utxos, {
      minConfirmations: JM_TAKER_UTXO_AGE,
    })
  }, [sourceJar])

  const hasCoinjoinPreconditionWarning = isCoinJoin && coinjoinPreconditionSummary?.isFulfilled === false

  const amountForFeeEstimate = useMemo(() => {
    if (values.amount?.isSweep === true) {
      return currentSweep.amount
    }
    return values.amount?.amount
  }, [currentSweep.amount, values.amount?.amount, values.amount?.isSweep])

  const estimatedMaxCollaboratorFee = useMemo(() => {
    if (!isCoinJoin || values.numCollaborators === undefined || amountForFeeEstimate === undefined) {
      return undefined
    }

    try {
      return estimateMaxCollaboratorFee(feeConfigValues, amountForFeeEstimate, values.numCollaborators)
    } catch (_ignoredOnPurpose) {
      return undefined
    }
  }, [amountForFeeEstimate, feeConfigValues, isCoinJoin, values.numCollaborators])

  // JoinBlaket: the largest amount one CoinJoin can send from the source jar,
  // computed by jmwalletd with the taker's own rules (GET /taker/max-coinjoin).
  const sourceJarUtxoKey = useMemo(
    () =>
      (sourceJar?.utxos ?? [])
        .map((utxo) => `${utxo.utxo}:${utxo.frozen ? 1 : 0}:${Math.min(utxo.confirmations, 100)}`)
        .join(','),
    [sourceJar],
  )
  const maxCoinjoinEnabled = isCoinJoin === true && isSweep !== true && sourceJar !== undefined && !disabled
  const maxCoinjoinQuery = useMaxCoinjoin(
    walletFileName,
    {
      mixdepth: sourceJarIndex,
      counterparties: values.numCollaborators,
      txfee: txFeeRequestValue(values.txFee),
      utxoKey: sourceJarUtxoKey,
    },
    maxCoinjoinEnabled,
  )
  const maxCoinjoinAuto = isCoinJoin === true && isSweep !== true ? maxCoinjoinQuery.data : undefined

  // JoinBlaket: "Combine these coins anyway" (jar 0). Ticked, the CoinJoin spends
  // exactly every selected coin of jar 0 (`input_utxos`): the unfrozen ones,
  // never a fidelity bond, and only those with the confirmations a CoinJoin needs.
  const md0MergeOptIn = isMd0MergeOptIn({
    source: { fromJar: sourceJarIndex },
    amount: { isSweep },
    isCoinJoin,
    allowMd0Merge,
  })
  const md0Merge = useMemo(() => {
    const minConfirmations = maxCoinjoinAuto?.min_confirmations
    if (sourceJarIndex !== 0 || minConfirmations === undefined) return { ids: [], total: 0, young: 0 }
    const candidates = (sourceJar?.utxos ?? []).filter((utxo) => !utxo.frozen && !fb.utxo.isFidelityBond(utxo))
    const inputs = candidates.filter((utxo) => utxo.confirmations >= minConfirmations)
    return {
      ids: inputs.map((utxo) => utxo.utxo),
      total: inputs.reduce((sum, utxo) => sum + utxo.value, 0),
      young: candidates.length - inputs.length,
    }
  }, [sourceJar, sourceJarIndex, maxCoinjoinAuto?.min_confirmations])
  const maxCoinjoinMergedQuery = useMaxCoinjoin(
    walletFileName,
    {
      mixdepth: sourceJarIndex,
      counterparties: values.numCollaborators,
      txfee: txFeeRequestValue(values.txFee),
      utxoKey: sourceJarUtxoKey,
      inputUtxos: md0Merge.ids,
    },
    maxCoinjoinEnabled && md0MergeOptIn && md0Merge.ids.length > 0,
  )
  const maxCoinjoinMerged = md0MergeOptIn ? maxCoinjoinMergedQuery.data : undefined
  // An engine before 0.45.0-xbt2 ignores `input_utxos`: keep the usual jar 0 limit then.
  const md0MergeUnsupported = maxCoinjoinMerged !== undefined && typeof maxCoinjoinMerged.input_count !== 'number'
  const md0MergeActive = md0MergeOptIn && !md0MergeUnsupported && md0Merge.ids.length > 0
  // JoinBlaket: a CoinJoin with coins of several jars: the max for exactly those coins.
  const multiJarCoinjoin = isCoinJoin === true && multiJarActive && currentSweep.ids.length > 0
  const maxCoinjoinMultiJarQuery = useMaxCoinjoin(
    walletFileName,
    {
      mixdepth: currentSweep.jarIndexes[0],
      counterparties: values.numCollaborators,
      txfee: txFeeRequestValue(values.txFee),
      utxoKey: currentSweep.ids.join(','),
      inputUtxos: currentSweep.ids,
      multiJar: true,
    },
    maxCoinjoinEnabled && multiJarCoinjoin,
  )
  const maxCoinjoin = multiJarCoinjoin
    ? maxCoinjoinMultiJarQuery.data
    : md0MergeActive
      ? maxCoinjoinMerged
      : maxCoinjoinAuto
  // Offered while jar 0's no-merge rule limits the CoinJoin, and kept once ticked
  // (not with coins of several jars: those already combine jar 0's coins).
  const showMd0MergeOptIn =
    isCoinJoin === true &&
    isSweep !== true &&
    sourceJarIndex === 0 &&
    !multiJarActive &&
    (allowMd0Merge === true || maxCoinjoinAuto?.limited_by === 'md0_no_merge')
  // The opt-in is per send: it goes back off when the source jar or the send type changes.
  useEffect(() => {
    setValue('allowMd0Merge', false)
  }, [setValue, sourceJarIndex, isCoinJoin, isSweep])
  const md0MergeIdsKey = md0Merge.ids.join(',')
  useEffect(() => {
    setValue('md0MergeUtxos', md0MergeActive && md0MergeIdsKey !== '' ? md0MergeIdsKey.split(',') : undefined)
  }, [setValue, md0MergeActive, md0MergeIdsKey])
  const amountAsNumber = values.amount?.amount === undefined ? undefined : Number(values.amount.amount)
  const amountTooLargeForCoinjoin = maxCoinjoinVerdict(maxCoinjoin, amountAsNumber) === 'too_much'
  // JoinBlaket: each maker must cover the whole amount alone (warning only, see MakerLiquidityWarning)
  const amountForMakerLiquidity = isSweep === true ? values.amount?.sweepAmount : amountAsNumber

  // JoinBlaket: never send coins of several jars without showing where the change goes.
  const multiJarChangeAddressMissing = multiJarToApricot && isSweep !== true && multiJarChangeAddress === undefined

  const doOnSubmit = handleSubmit(onSubmit)

  const applyBip21Result = useCallback(
    (result: Bip21ParseResult) => {
      setValue('destination.address', result.address, { shouldValidate: true })
      setValue('destination.fromJar', undefined, { shouldValidate: true })
      if (result.amount !== undefined) {
        setValue('amount.amount', result.amount, { shouldValidate: true })
        setValue('amount.isSweep', false, { shouldValidate: true })
      }
    },
    [setValue],
  )

  const handleAddressPaste = useCallback(
    (event: React.ClipboardEvent<HTMLInputElement>) => {
      const pasted = event.clipboardData.getData('text') ?? ''
      const parsed = parseBip21Uri(pasted)
      if (!parsed) return

      event.preventDefault()
      applyBip21Result(parsed)
      if (parsed.fromUri) {
        toast.success(t('send.qr_scan_bip21_applied'))
      }
    },
    [applyBip21Result, t],
  )

  return (
    <>
      <AddressFromJarSelectorDialog
        open={showAddressFromJarSelectorDialog}
        onOpenChange={setShowAddressFromJarSelectorDialog}
        title={t('send.title_jar_selector')}
        walletFileName={walletFileName}
        jars={jars}
        disabledJars={sourceJar === undefined ? [] : [sourceJar]}
        walletBalanceSummary={walletBalanceSummary}
        onError={(_ignoredOnPurpose) => {
          toast.error(t('global.errors.error_loading_address_failed'))
          setValue('destination.address', '', { shouldValidate: true })
          setValue('destination.fromJar', undefined, { shouldValidate: true })
        }}
        onConfirm={(jarIndex, addressInfo) => {
          setValue('destination.address', addressInfo.address, { shouldValidate: true })
          setValue('destination.fromJar', jarIndex, { shouldValidate: true })

          setShowAddressFromJarSelectorDialog(false)
        }}
      />
      <QrScannerDialog open={showQrScannerDialog} onOpenChange={setShowQrScannerDialog} onScan={applyBip21Result} />
      {multiJarActive && (
        <MultiJarUtxoDialog
          open={showMultiJarUtxoDialog}
          onOpenChange={setShowMultiJarUtxoDialog}
          jars={multiJarJars}
          sweepOptions={multiJarOptions}
          excludedIds={multiJarExcludedUtxos ?? []}
          onApply={(excluded) => setValue('multiJarExcludedUtxos', excluded, { shouldValidate: true })}
        />
      )}

      <FormProvider
        control={control}
        register={register}
        handleSubmit={handleSubmit}
        formState={formState}
        setValue={setValue}
        trigger={trigger}
        {...sendFormMethods}
      >
        <form onSubmit={(event) => void doOnSubmit(event)} className={cn('flex flex-col gap-4', className)} noValidate>
          <div className="space-y-4">
            <Field className="space-y-4" data-invalid={errors.source?.fromJar !== undefined}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <FieldLabel>{t('send.label_source_jar')}</FieldLabel>
                {sourceJarLabelButton?.(
                  errors.source,
                  multiJarActive ? () => setShowMultiJarUtxoDialog(true) : undefined,
                )}
              </div>
              <div className="flex flex-1 flex-row flex-wrap items-start justify-around gap-8">
                {jars.map((jar, index) => {
                  const noFunds =
                    jar.balanceSummary.calculatedAvailableBalanceInSats <= 0 &&
                    jar.balanceSummary.calculatedAvailableFrozenBalanceInSats <= 0

                  const isSelected = sourceJarIndex === jar.jarIndex

                  return (
                    <SelectableJar
                      key={index}
                      name={jar.name}
                      color={jar.color}
                      totalBalance={jar.balanceSummary.calculatedTotalBalanceInSats}
                      availableBalance={jar.balanceSummary.calculatedAvailableBalanceInSats}
                      frozenOrLockedBalance={jar.balanceSummary.calculatedFrozenOrLockedBalanceInSats}
                      totalWalletBalance={walletBalanceSummary.calculatedTotalBalanceInSats}
                      isSelected={isSelected}
                      onClick={() => {
                        if (isSelected) {
                          if (multiJarActive) setShowMultiJarUtxoDialog(true)
                          else onSourceJarClicked?.(sourceJarIndex)
                        }
                      }}
                      onSelect={() => {
                        setValue('source.fromJar', jar.jarIndex, {
                          shouldValidate: true,
                          shouldDirty: true,
                          shouldTouch: true,
                        })

                        if (isSweep === true) {
                          setValue('amount.isSweep', false, { shouldValidate: true })
                          setValue('amount.sweepAmount', undefined, { shouldValidate: true })
                          setValue('amount.sweepUtxos', undefined, { shouldValidate: true })
                          setValue('amount.amount', undefined, { shouldValidate: true })
                        }
                        if (destinationJarIndex === jar.jarIndex) {
                          setValue('destination.address', '', { shouldValidate: true })
                          setValue('destination.fromJar', undefined, { shouldValidate: true })
                        } else if (destinationAddress !== undefined) {
                          void trigger('destination.address')
                        }
                      }}
                      disabled={disabled || noFunds}
                    />
                  )
                })}
              </div>
              {errors.source?.fromJar?.message ? <FieldError>{errors.source?.fromJar.message}</FieldError> : null}
            </Field>
            {hasCoinjoinPreconditionWarning && coinjoinPreconditionSummary && (
              <SendCoinjoinPreconditionAlert summary={coinjoinPreconditionSummary} />
            )}
            {!disabled && isCoinJoin && !orderbookCheckIsLoading && !orderbookCheckIsError && !hasOrders && (
              <OrderbookEmptyAlert isChecking={orderbookCheckIsFetching} onCheckClick={orderbookRefetch} />
            )}
          </div>

          <div className="space-y-2">
            <Field data-invalid={errors.destination !== undefined}>
              <FieldLabel htmlFor="send-destination">
                {t('send.label_recipient')}
                {destinationAddressInfo?.network && destinationAddressInfo.network !== Network.mainnet && (
                  <Badge variant="outline">{destinationAddressInfo.network}</Badge>
                )}
              </FieldLabel>
              <ButtonGroup
                className={cn('w-full', {
                  hidden: destinationJar !== undefined,
                })}
              >
                <Input
                  id="send-destination"
                  {...register('destination.address', {
                    required: destinationJar === undefined,
                    disabled,
                  })}
                  type="text"
                  className="font-mono"
                  placeholder={t('send.placeholder_recipient')}
                  onPaste={handleAddressPaste}
                  autoComplete="off"
                  spellCheck={false}
                />

                <Button
                  id="show-qr-scanner-trigger"
                  type="button"
                  variant="outline"
                  size="lg"
                  className="shrink-0"
                  disabled={disabled}
                  onClick={() => setShowQrScannerDialog(true)}
                >
                  <ScanQrCodeIcon />
                  <span className="sr-only">{t('send.qr_scan_title')}</span>
                </Button>
                <Button
                  id="show-address-from-jar-selector-trigger"
                  type="button"
                  variant="outline"
                  size="lg"
                  className="shrink-0"
                  disabled={disabled}
                  onClick={() => setShowAddressFromJarSelectorDialog(true)}
                >
                  <MilkIcon />
                  <span className="sr-only">{t('send.button_choose_jar')}</span>
                </Button>
              </ButtonGroup>
              <ButtonGroup
                className={cn(responsiveSelectionButtonGroupClass, {
                  hidden: destinationJar === undefined,
                })}
              >
                {destinationJar === undefined || !values.destination?.address ? undefined : (
                  <>
                    <div
                      id="send-destination-address-from-jar"
                      className={cn(
                        inputVariants(),
                        'flex min-h-10 min-w-0 flex-col items-start justify-center gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2',
                        'bg-input/50 dark:bg-input/80 h-auto',
                      )}
                    >
                      <Address value={values.destination.address} copyable={true} className="text-xs sm:text-sm" />
                      <Badge className="shrink-0 text-sm" variant={jarBadgeVariant(destinationJar.jarIndex)}>
                        {destinationJar.name} <span className="text-xs">#{destinationJar.jarIndex}</span>
                      </Badge>
                    </div>

                    <Button
                      id="clear-address-from-jar-selector-trigger"
                      type="button"
                      variant="outline"
                      size="lg"
                      className="w-auto"
                      disabled={disabled}
                      onClick={() => {
                        setValue('destination.address', '', { shouldValidate: true })
                        setValue('destination.fromJar', undefined, { shouldValidate: true })
                      }}
                    >
                      <XIcon /> {t('global.clear')}
                    </Button>
                  </>
                )}
              </ButtonGroup>

              {errors.destination?.address?.message ? (
                <FieldError>{errors.destination.address.message}</FieldError>
              ) : null}
              {errors.destination?.fromJar?.message ? (
                <FieldError>{errors.destination.fromJar.message}</FieldError>
              ) : null}
              {destinationInSourceJar && (
                <Alert variant="warning" data-testid="destination-in-source-jar">
                  <AlertTriangleIcon />
                  <AlertDescription>{t('send.feedback_address_from_source_jar')}</AlertDescription>
                </Alert>
              )}
            </Field>
          </div>

          <div className="space-y-2">
            <Field data-invalid={errors.amount !== undefined}>
              <FieldLabel htmlFor="send-amount">{t('send.label_amount_input')}</FieldLabel>

              <ButtonGroup
                className={cn('relative w-full', {
                  hidden: isSweep === true,
                })}
              >
                {/* JoinBlaket: thousands separators while typing; the form value stays a number */}
                <Controller
                  control={control}
                  name="amount.amount"
                  disabled={disabled}
                  render={({ field }) => (
                    <SatsAmountInput
                      id="send-amount"
                      ref={field.ref}
                      name={field.name}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      disabled={field.disabled}
                      className="pl-9"
                      placeholder={t('send.placeholder_amount_input')}
                    />
                  )}
                />
                <div className="absolute top-1/2 left-0 flex -translate-y-1/2 items-center px-3">
                  {FieldPrefixSatSymbol}
                </div>
                <Button
                  id="btn-sweep-trigger"
                  type="button"
                  variant="outline"
                  size="lg"
                  className="shrink-0"
                  disabled={disabled || sourceJar === undefined || currentSweep.ids.length === 0 || isSweep === true}
                  onClick={() => {
                    setValue('amount.isSweep', true, { shouldValidate: true })
                    setValue('amount.sweepAmount', currentSweep.amount, { shouldValidate: true })
                    setValue('amount.sweepUtxos', currentSweep.ids, { shouldValidate: true })
                    setValue('amount.amount', undefined, { shouldValidate: true })
                  }}
                >
                  <BrushCleaningIcon /> {t('send.button_sweep')}
                </Button>
              </ButtonGroup>

              <ButtonGroup
                className={cn(responsiveSelectionButtonGroupClass, {
                  hidden: isSweep !== true,
                })}
              >
                <div
                  id="send-amount-sweep-from-jar"
                  className={cn(
                    inputVariants(),
                    'flex min-h-10 min-w-0 flex-col items-start justify-center gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2',
                    'bg-input/50 dark:bg-input/80 h-auto',
                  )}
                  aria-disabled
                >
                  {values.amount?.sweepAmount !== undefined && (
                    <Balance valueString={values.amount.sweepAmount.toFixed(0)} />
                  )}

                  {multiJarActive && currentSweep.jarIndexes.length > 0 ? (
                    <div className="flex flex-wrap gap-1" data-testid="sweep-multi-jar-badges">
                      {jars
                        .filter((jar) => currentSweep.jarIndexes.includes(jar.jarIndex))
                        .map((jar) => (
                          <Badge
                            key={jar.jarIndex}
                            className="shrink-0 text-sm"
                            variant={jarBadgeVariant(jar.jarIndex)}
                          >
                            {jar.name} <span className="text-xs">#{jar.jarIndex}</span>
                          </Badge>
                        ))}
                    </div>
                  ) : (
                    <Badge className="shrink-0 text-sm" variant={jarBadgeVariant(sourceJar?.jarIndex)}>
                      {sourceJar?.name} <span className="text-xs">#{sourceJar?.jarIndex}</span>
                    </Badge>
                  )}
                </div>

                <Button
                  id="btn-sweep-clear-trigger"
                  type="button"
                  variant="outline"
                  size="lg"
                  className="w-auto"
                  disabled={disabled || isSweep !== true}
                  onClick={() => {
                    setValue('amount.isSweep', false, { shouldValidate: true })
                    setValue('amount.sweepAmount', undefined, { shouldValidate: true })
                    setValue('amount.sweepUtxos', undefined, { shouldValidate: true })
                    setValue('amount.amount', undefined, { shouldValidate: true })
                  }}
                >
                  <XIcon /> {t('send.button_clear_sweep')}
                </Button>
              </ButtonGroup>
              {errors.amount?.amount?.message ? <FieldError>{errors.amount.amount.message}</FieldError> : null}
              {errors.amount?.sweepAmount?.message ? (
                <FieldError>{errors.amount.sweepAmount.message}</FieldError>
              ) : null}
              {errors.amount?.sweepUtxos?.message ? <FieldError>{errors.amount.sweepUtxos.message}</FieldError> : null}
              {errors.amount?.isSweep?.message ? <FieldError>{errors.amount.isSweep.message}</FieldError> : null}
              {sourceJar !== undefined && currentSweep.frozenCount > 0 && (
                <FieldDescription data-testid="frozen-coins-hint">
                  {t('send.text_frozen_coins_hint', {
                    count: currentSweep.frozenCount,
                    amount: formatSats(currentSweep.frozenAmount),
                  })}
                </FieldDescription>
              )}
              {maxCoinjoin && sourceJar && (
                <MaxCoinjoinHint
                  data={maxCoinjoin}
                  amount={amountAsNumber}
                  jarName={
                    multiJarCoinjoin
                      ? jars
                          .filter((jar) => currentSweep.jarIndexes.includes(jar.jarIndex))
                          .map((jar) => jar.name)
                          .join(' + ')
                      : sourceJar.name
                  }
                />
              )}
              {showMd0MergeOptIn && (
                <Md0MergeOptIn
                  checked={allowMd0Merge === true}
                  disabled={disabled || isSubmitting}
                  onCheckedChange={(checked) => setValue('allowMd0Merge', checked)}
                  coinCount={md0Merge.ids.length}
                  coinTotal={md0Merge.total}
                  youngCount={md0Merge.young}
                  minConfirmations={maxCoinjoinAuto?.min_confirmations}
                  unsupported={md0MergeOptIn && md0MergeUnsupported}
                />
              )}
              {multiJarOffered && sourceJar !== undefined && (
                <MultiJarOptIn
                  checked={allowMultiJar === true}
                  disabled={disabled || isSubmitting}
                  coinjoin={isCoinJoin === true}
                  sweepOptions={multiJarOptions}
                  onCheckedChange={(checked) => {
                    setValue('allowMultiJar', checked)
                    if (checked) setValue('allowMd0Merge', false)
                  }}
                  jars={jars}
                  sourceJarIndex={sourceJar.jarIndex}
                  selectedJarIndexes={multiJarIndexes ?? []}
                  onSelectedJarIndexesChange={(jarIndexes) => setValue('multiJarIndexes', jarIndexes)}
                  coinCount={multiJarActive ? currentSweep.ids.length : 0}
                  coinTotal={currentSweep.amount}
                  changeJarName={jars.find((jar) => jar.jarIndex === multiJarChangeJar)?.name}
                  spentJarNames={jars
                    .filter((jar) => currentSweep.jarIndexes.includes(jar.jarIndex))
                    .map((jar) => jar.name)}
                  onSelectCoins={multiJarActive ? () => setShowMultiJarUtxoDialog(true) : undefined}
                  excludedCount={multiJarExcludedCount}
                  apricotChange={
                    multiJarToApricot
                      ? {
                          jarName: apricotJar?.name ?? `#${MULTI_JAR_CHANGE_JAR}`,
                          address: multiJarChangeAddress,
                          loading: multiJarChangeAddressQuery.isLoading,
                          error: multiJarChangeAddressQuery.isError && isSweep !== true,
                          sweep: isSweep === true,
                        }
                      : undefined
                  }
                />
              )}
              {isCoinJoin === true && (
                <MakerLiquidityWarning
                  offers={orderbookData?.offers}
                  amount={amountForMakerLiquidity}
                  makers={values.numCollaborators}
                />
              )}
            </Field>
          </div>

          <Accordion type="single" collapsible>
            <AccordionItem value="options">
              <AccordionTrigger
                className={cn({
                  'text-destructive': !collapsibleFormElementsValid,
                })}
              >
                <div className="flex items-center gap-2">
                  {!collapsibleFormElementsValid ? <AlertTriangleIcon /> : null}
                  {t('send.sending_options')}
                </div>
              </AccordionTrigger>

              <AccordionContent
                className={cn('flex flex-col gap-6 py-2', 'mx-1' /* add x-spacing for input component focus state*/)}
              >
                <Field orientation="horizontal" className="gap-4" data-invalid={errors.isCoinJoin !== undefined}>
                  <Switch
                    id="switch-is-collaborative-transaction"
                    checked={isCoinJoin}
                    onCheckedChange={(checked) => {
                      setValue('isCoinJoin', checked, {
                        shouldValidate: true,
                        shouldDirty: true,
                        shouldTouch: true,
                      })
                      setValue(
                        'numCollaborators',
                        checked
                          ? (collaboratorCount ?? initialNumberOfCollaborators(minNumberOfCollaborators))
                          : undefined,
                        {
                          shouldValidate: true,
                          shouldDirty: true,
                          shouldTouch: true,
                        },
                      )
                    }}
                    disabled={disabled}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col items-start gap-0">
                      <FieldLabel htmlFor="switch-is-collaborative-transaction">{t('send.toggle_coinjoin')}</FieldLabel>
                      <FieldDescription>{t('send.toggle_coinjoin_subtitle')}</FieldDescription>
                    </div>
                  </div>
                </Field>

                {isCoinJoin && (
                  <div className="space-y-2">
                    <Field className="gap-4" data-invalid={errors.numCollaborators !== undefined}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-col items-start gap-0">
                          <FieldLabel htmlFor="send-num-collaborators">
                            {t('send.label_num_collaborators', {
                              numCollaborators: values.numCollaborators ?? '?',
                            })}
                          </FieldLabel>
                          <FieldDescription className="text-xs">
                            {t('send.description_num_collaborators')}
                          </FieldDescription>
                        </div>
                        <span className="text-foreground">{values.numCollaborators}</span>
                      </div>
                      <SliderWithInput
                        id="send-num-collaborators"
                        min={minNumberOfCollaborators}
                        max={MAX_NUM_COLLABORATORS}
                        value={values.numCollaborators === undefined ? undefined : [values.numCollaborators]}
                        onValueChange={(values: number[]) => setValue('numCollaborators', values[0])}
                        disabled={disabled}
                      />
                      {errors.numCollaborators?.message ? (
                        <FieldError>{errors.numCollaborators.message}</FieldError>
                      ) : null}
                    </Field>
                    {estimatedMaxCollaboratorFee && (
                      <div className="text-muted-foreground inline-flex items-center">
                        <span>{t('send.fee_breakdown.title', { maxCollaboratorFee: '≤' })}</span>
                        <Balance
                          className="text-foreground font-semibold"
                          valueString={String(estimatedMaxCollaboratorFee.maxFee)}
                        />

                        <span className="ml-0.75">
                          ({factorToPercentage(estimatedMaxCollaboratorFee.fractionOfAmount, 2)}%)
                        </span>
                      </div>
                    )}
                  </div>
                )}
                <TxFeeForm />
              </AccordionContent>
            </AccordionItem>
          </Accordion>

          <Button
            type="submit"
            variant={
              disabled
                ? 'outline'
                : !isCoinJoin
                  ? 'destructive'
                  : hasCoinjoinPreconditionWarning
                    ? 'secondary'
                    : undefined
            }
            disabled={disabled || isSubmitting || amountTooLargeForCoinjoin || multiJarChangeAddressMissing}
            className="w-full"
            size="xxl"
          >
            {isSubmitting ? (
              <>
                <Spinner className="motion-reduce:hidden" />
                {t('send.text_sending')}
              </>
            ) : (
              <>
                {!isCoinJoin ? (
                  <>{t('send.button_send_without_improved_privacy')}</>
                ) : hasCoinjoinPreconditionWarning ? (
                  <>{t('send.button_send_despite_warning')}</>
                ) : (
                  <>{t('send.button_send')}</>
                )}
              </>
            )}
          </Button>

          {debug && (
            <Card className="mt-8">
              <CardHeader className="grid">
                <DevBadge className="justify-self-end" />
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <div className="overflow-scroll">
                  <code className="text-destructive">isValid:</code>
                  <pre className="text-xs">{JSON.stringify(isValid, null, 2)}</pre>
                </div>
                <div className="overflow-scroll">
                  <code className="text-destructive">values:</code>
                  <pre className="text-xs">{JSON.stringify(values, null, 2)}</pre>
                </div>
                <div className="overflow-scroll">
                  <code className="text-destructive">errors:</code>
                  <pre className="text-xs">{JSON.stringify(errors.source?.message, null, 2)}</pre>
                  <pre className="text-xs">{JSON.stringify(errors.source?.fromJar?.message, null, 2)}</pre>

                  <pre className="text-xs">{JSON.stringify(errors.destination?.message, null, 2)}</pre>
                  <pre className="text-xs">{JSON.stringify(errors.destination?.address?.message, null, 2)}</pre>
                  <pre className="text-xs">{JSON.stringify(errors.destination?.fromJar?.message, null, 2)}</pre>

                  <pre className="text-xs">{JSON.stringify(errors.amount?.message, null, 2)}</pre>
                  <pre className="text-xs">{JSON.stringify(errors.amount?.amount?.message, null, 2)}</pre>
                  <pre className="text-xs">{JSON.stringify(errors.amount?.isSweep?.message, null, 2)}</pre>
                </div>
                <div className="overflow-scroll">
                  <code className="text-destructive">schema:</code>
                  <pre className="text-xs">{JSON.stringify(schema, null, 2)}</pre>
                </div>
              </CardContent>
            </Card>
          )}
        </form>
      </FormProvider>
    </>
  )
}
