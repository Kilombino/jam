import type { Jar } from '@/context/JamWalletInfoContext'
import type { Utxo } from '@/hooks/useQueryUtxos'
import * as fb from '@/lib/fidelityBondUtils'
import type { AmountSats, JarIndex } from '@/types/global'

/**
 * JoinBlaket: whether a coin can be part of a Send page sweep. Frozen coins are
 * never spent (the engine refuses a frozen `input_utxos` entry), and fidelity
 * bonds, locked or expired, are left to the bond flows of the Earn page.
 */
export const isSweepableUtxo = (utxo: Utxo) => !utxo.frozen && !fb.utxo.isFidelityBond(utxo)

/** A multi-jar send also needs confirmed coins (the engine refuses unconfirmed ones there). */
const isMultiJarSpendableUtxo = (utxo: Utxo, minConfirmations = 1) =>
  isSweepableUtxo(utxo) && utxo.confirmations >= Math.max(1, minConfirmations)

export interface SweepOptions {
  /** Coins of several jars (multi-jar send): confirmed coins only. */
  multiJar?: boolean
  /** With `multiJar`: the confirmations a coin needs (a CoinJoin needs the taker's `taker_utxo_age`). */
  minConfirmations?: number
}

const spendableFor = (options: SweepOptions) =>
  options.multiJar === true ? (utxo: Utxo) => isMultiJarSpendableUtxo(utxo, options.minConfirmations) : isSweepableUtxo

export interface SweepSelection {
  /** The exact coins (`txid:vout`) a sweep spends, sent as `input_utxos`. */
  ids: string[]
  /** The sum of their values: the amount shown for the sweep. */
  amount: AmountSats
  /** Frozen coins of the jar(s) (bonds aside): they are not spent and stay frozen. */
  frozenCount: number
  frozenAmount: AmountSats
  /** The jars the spent coins come from, ascending. */
  jarIndexes: JarIndex[]
}

const asJars = (jars: Jar | Jar[] | undefined): Jar[] => {
  if (jars === undefined) return []
  return Array.isArray(jars) ? jars : [jars]
}

/** What "Sweep" spends from the jar(s) right now: every unfrozen coin that is not a bond. */
export const sweepSelection = (jars: Jar | Jar[] | undefined, options: SweepOptions = {}): SweepSelection => {
  const spendable = spendableFor(options)
  const ordered = asJars(jars).toSorted((a, b) => a.jarIndex - b.jarIndex)
  const utxos = ordered.flatMap((jar) => jar.utxos)
  const spent = utxos.filter((utxo) => spendable(utxo))
  const kept = utxos.filter((utxo) => utxo.frozen && !fb.utxo.isFidelityBond(utxo))
  return {
    ids: spent.map((utxo) => utxo.utxo),
    amount: spent.reduce((sum, utxo) => sum + (utxo.value ?? 0), 0),
    frozenCount: kept.length,
    frozenAmount: kept.reduce((sum, utxo) => sum + (utxo.value ?? 0), 0),
    jarIndexes: ordered.filter((jar) => jar.utxos.some((utxo) => spendable(utxo))).map((jar) => jar.jarIndex),
  }
}

/** The pinned coins that can no longer be spent (frozen since, a bond, or gone from the jar(s)). */
export const unspendableSweepUtxos = (
  jars: Jar | Jar[] | undefined,
  ids: string[] | undefined,
  options: SweepOptions = {},
): string[] => {
  const spendable = spendableFor(options)
  const byId = new Map<string, Utxo>(asJars(jars).flatMap((jar) => jar.utxos.map((utxo) => [utxo.utxo, utxo] as const)))
  return (ids ?? []).filter((id) => {
    const utxo = byId.get(id)
    return utxo === undefined || !spendable(utxo)
  })
}
