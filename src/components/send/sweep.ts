import type { Jar } from '@/context/JamWalletInfoContext'
import type { Utxo } from '@/hooks/useQueryUtxos'
import * as fb from '@/lib/fidelityBondUtils'
import type { AmountSats } from '@/types/global'

/**
 * JoinBlaket: whether a coin can be part of a Send page sweep. Frozen coins are
 * never spent (the engine refuses a frozen `input_utxos` entry), and fidelity
 * bonds, locked or expired, are left to the bond flows of the Earn page.
 */
export const isSweepableUtxo = (utxo: Utxo) => !utxo.frozen && !fb.utxo.isFidelityBond(utxo)

export interface SweepSelection {
  /** The exact coins (`txid:vout`) a sweep spends, sent as `input_utxos`. */
  ids: string[]
  /** The sum of their values: the amount shown for the sweep. */
  amount: AmountSats
  /** Frozen coins of the jar (bonds aside): they are not spent and stay frozen. */
  frozenCount: number
  frozenAmount: AmountSats
}

/** What "Sweep" spends from `jar` right now: every unfrozen coin that is not a bond. */
export const sweepSelection = (jar: Jar | undefined): SweepSelection => {
  const utxos = jar?.utxos ?? []
  const spent = utxos.filter((utxo) => isSweepableUtxo(utxo))
  const kept = utxos.filter((utxo) => utxo.frozen && !fb.utxo.isFidelityBond(utxo))
  return {
    ids: spent.map((utxo) => utxo.utxo),
    amount: spent.reduce((sum, utxo) => sum + (utxo.value ?? 0), 0),
    frozenCount: kept.length,
    frozenAmount: kept.reduce((sum, utxo) => sum + (utxo.value ?? 0), 0),
  }
}

/** The pinned sweep coins that can no longer be spent (frozen since, a bond, or gone from the jar). */
export const unspendableSweepUtxos = (jar: Jar | undefined, ids: string[] | undefined): string[] => {
  const byId = new Map<string, Utxo>((jar?.utxos ?? []).map((utxo) => [utxo.utxo, utxo]))
  return (ids ?? []).filter((id) => {
    const utxo = byId.get(id)
    return utxo === undefined || !isSweepableUtxo(utxo)
  })
}
