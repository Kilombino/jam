import type { DirectSendRequest, DoCoinjoinRequest } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { TX_FEE_UNITS } from '@/lib/feeConfig'
import { isValidAddress, normalizeBitcoinAddress } from '@/lib/formValidation'
import { isValidInteger, isValidNumber } from '@/lib/utils'
import type { SendFormValues } from './types'

const ensureInteger = (value: unknown, message: string): number => {
  if (!isValidInteger(value)) {
    throw new TypeError(message)
  }
  return value
}

/** The `txfee` request value (block target, or sat/kvB) for a fee form value. */
export const txFeeRequestValue = (txFee: Partial<SendFormValues['txFee']> | undefined): number | undefined => {
  if (txFee === undefined) return undefined
  if (txFee.txFeeUnit === TX_FEE_UNITS.BLOCKS && txFee.txFeeInBlocks !== undefined) {
    return txFee.txFeeInBlocks
  } else if (txFee.txFeeUnit === TX_FEE_UNITS.SATS_PER_VBYTE && txFee.txFeeInSatsPerVbyte !== undefined) {
    return Math.ceil(txFee.txFeeInSatsPerVbyte * 1_000)
  }
  return undefined
}

const txFeeValueForRequest = (data: SendFormValues): number | undefined => txFeeRequestValue(data.txFee)

/**
 * JoinBlaket: the coins of a multi-jar send (several jars combined on purpose:
 * a direct send, or a CoinJoin with an engine that has `xbt_multi_jar_coinjoin`),
 * or undefined when this send is not one. The form only fills `multiJarUtxos`
 * while the opt-in is offered and ticked for this kind of send.
 */
export const multiJarInputUtxos = (data: {
  isCoinJoin?: boolean
  allowMultiJar?: boolean
  multiJarUtxos?: string[]
}): string[] | undefined =>
  data.allowMultiJar === true && data.multiJarUtxos !== undefined && data.multiJarUtxos.length > 0
    ? data.multiJarUtxos
    : undefined

/**
 * The direct-send body, with JoinBlaket's `multi_jar` (inputs from several jars,
 * engine ≥ 0.45.0-xbt4) and `change_address` (change to jar 0, engine ≥ 0.45.0-xbt6).
 */
export type DirectSendRequestXbt = DirectSendRequest & { multi_jar?: boolean; change_address?: string }

/** JoinBlaket: the jar 0 change address of a multi-jar send, when it has one. */
const multiJarChangeAddress = (data: SendFormValues): { change_address?: string } =>
  data.multiJarChangeAddress !== undefined && data.multiJarChangeAddress !== ''
    ? { change_address: data.multiJarChangeAddress }
    : {}

export const buildNonCollaborativeSendRequest = (data: SendFormValues): DirectSendRequestXbt => {
  if (data.amount === undefined) {
    throw new Error('Cannot trigger non-collaborative transaction: Invalid amount given.')
  }
  if (data.destination === undefined || !isValidAddress(data.destination.address)) {
    throw new Error('Cannot trigger non-collaborative transaction: Invalid bitcoin address given.')
  }
  if (data.source?.fromJar === undefined) {
    throw new Error('Cannot trigger non-collaborative transaction: Invalid source jar given.')
  }
  if (data.amount.isSweep === true && data.amount.amount !== undefined) {
    throw new Error('Cannot trigger non-collaborative transaction: Invalid amount given for sweep.')
  }
  if (data.amount.isSweep === true && (data.amount.sweepUtxos === undefined || data.amount.sweepUtxos.length === 0)) {
    throw new Error('Cannot trigger non-collaborative transaction: Missing utxos to sweep.')
  }

  const txfee = txFeeValueForRequest(data)
  const multiJarUtxos = multiJarInputUtxos(data)
  if (multiJarUtxos !== undefined) {
    if (data.multiJarChangeJar === undefined) {
      throw new Error('Cannot trigger non-collaborative transaction: Missing change jar for coins of several jars.')
    }
    // The chosen coins of the chosen jars are spent; a sweep pins the very same set.
    return {
      amount_sats: data.amount.isSweep === true ? 0 : data.amount.amount,
      destination: normalizeBitcoinAddress(data.destination.address),
      mixdepth: data.multiJarChangeJar,
      txfee,
      input_utxos: data.amount.isSweep === true ? data.amount.sweepUtxos : multiJarUtxos,
      multi_jar: true,
      ...multiJarChangeAddress(data),
    }
  }

  return {
    amount_sats: data.amount.isSweep === true ? 0 : data.amount.amount,
    destination: normalizeBitcoinAddress(data.destination.address),
    mixdepth: data.source.fromJar,
    txfee,
    input_utxos: data.amount.isSweep === true ? data.amount.sweepUtxos : undefined,
  }
}

/** Whether this send carries the jar 0 merge opt-in (collaborative, jar 0, not a sweep, ticked). */
export const isMd0MergeOptIn = (data: {
  source?: { fromJar?: number }
  amount?: { isSweep?: boolean }
  isCoinJoin?: boolean
  allowMd0Merge?: boolean
}) =>
  data.allowMd0Merge === true && data.isCoinJoin === true && data.source?.fromJar === 0 && data.amount?.isSweep !== true

/** JoinBlaket: the jar 0 coins this send spends together, or `undefined` without the opt-in. */
export const md0MergeInputUtxos = (data: SendFormValues): string[] | undefined =>
  isMd0MergeOptIn(data) && data.md0MergeUtxos !== undefined && data.md0MergeUtxos.length > 0
    ? data.md0MergeUtxos
    : undefined

/** The CoinJoin body, with JoinBlaket's `multi_jar` (engine ≥ 0.45.0-xbt5) and `change_address` (≥ 0.45.0-xbt6). */
export type DoCoinjoinRequestXbt = DoCoinjoinRequest & { multi_jar?: boolean; change_address?: string }

export const buildCollaborativeSendRequest = (data: SendFormValues): DoCoinjoinRequestXbt => {
  const sourceJarIndex = ensureInteger(data.source?.fromJar, 'Invalid source jar.')
  if (sourceJarIndex < 0) {
    throw new Error('Invalid source jar.')
  }

  const rawAddress: unknown = data.destination.address
  const address = typeof rawAddress === 'string' ? normalizeBitcoinAddress(rawAddress) : rawAddress
  if (!isValidAddress(address)) {
    throw new Error('Invalid bitcoin address.')
  }

  const counterparties = ensureInteger(data.numCollaborators, 'Invalid number of collaborators.')
  if (counterparties < 1) {
    throw new Error('Invalid number of collaborators.')
  }

  const amountSats = data.amount.isSweep ? 0 : ensureInteger(data.amount.amount, 'Invalid amount.')
  if (!data.amount.isSweep && amountSats <= 0) {
    throw new Error('Invalid amount.')
  }
  if (data.amount.isSweep && (data.amount.sweepUtxos === undefined || data.amount.sweepUtxos.length === 0)) {
    throw new Error('Missing utxos to sweep.')
  }

  const txfee = txFeeValueForRequest(data)
  if (txfee !== undefined && (!isValidNumber(txfee) || txfee <= 0)) {
    throw new Error('Invalid transaction fee.')
  }

  const multiJarUtxos = multiJarInputUtxos(data)
  if (multiJarUtxos !== undefined) {
    if (data.multiJarChangeJar === undefined) {
      throw new Error('Missing change jar for coins of several jars.')
    }
    // JoinBlaket: exactly the chosen coins of several jars; change to jar 0 at the
    // address shown (engine ≥ 0.45.0-xbt6), else to the lowest of those jars.
    return {
      mixdepth: data.multiJarChangeJar,
      amount_sats: amountSats,
      counterparties,
      destination: address,
      txfee,
      input_utxos: data.amount.isSweep ? data.amount.sweepUtxos : multiJarUtxos,
      multi_jar: true,
      ...multiJarChangeAddress(data),
    }
  }

  return {
    mixdepth: sourceJarIndex,
    amount_sats: amountSats,
    counterparties,
    destination: address,
    txfee,
    // JoinBlaket: with "Combine these coins anyway", exactly the selected jar 0 coins.
    input_utxos: data.amount.isSweep ? data.amount.sweepUtxos : md0MergeInputUtxos(data),
  }
}
