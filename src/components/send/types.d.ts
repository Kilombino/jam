import type { AmountSats, BitcoinAddress, JarIndex } from '@/types/global'
import type { TxFeeFormValues } from './TxFeeForm.schema'

export type SourceValue = {
  fromJar: JarIndex
}

export type DestinationValue = {
  address: BitcoinAddress
  fromJar: JarIndex | undefined
}

export type AmountValue =
  | {
      amount: AmountSats
      isSweep: false
      sweepAmount: undefined
      sweepUtxos: undefined
    }
  | {
      amount: undefined
      isSweep: true
      sweepAmount: AmountSats
      /**
       * The exact utxos (as `txid:vout` strings) that made up the source jar's
       * available balance at the moment "Sweep" was clicked. Sent as
       * `input_utxos` so the backend sweeps precisely these utxos instead of
       * re-deriving "everything unfrozen in the mixdepth" at broadcast time,
       * which can silently differ if the jar's contents changed in between.
       */
      sweepUtxos: string[]
    }

export interface SendFormValues {
  source: SourceValue
  destination: DestinationValue
  amount: AmountValue
  isCoinJoin: boolean
  numCollaborators?: number
  txFee: TxFeeFormValues['txFee']
  /**
   * JoinBlaket: the user's explicit opt-in to combine jar 0 coins that did not
   * come from a CoinJoin in this collaborative send. Off by default; only
   * offered while jar 0's limit (`md0_no_merge`) applies.
   */
  allowMd0Merge?: boolean
  /**
   * JoinBlaket: with `allowMd0Merge`, every selected coin of jar 0 (unfrozen,
   * never a fidelity bond, confirmed enough), as `txid:vout`. Sent as
   * `input_utxos`, so the CoinJoin spends exactly all of them together.
   */
  md0MergeUtxos?: string[]
  /**
   * JoinBlaket: direct (non-collaborative) send that combines coins of several
   * jars on purpose. Off by default; offered only when the engine advertises
   * `xbt_multi_jar_direct_send`.
   */
  allowMultiJar?: boolean
  /** JoinBlaket: the other jars to spend from, besides `source.fromJar`. */
  multiJarIndexes?: JarIndex[]
  /**
   * JoinBlaket: with `allowMultiJar`, every unfrozen, confirmed, non-bond coin
   * of the chosen jars (`txid:vout`), all spent together (`input_utxos`).
   */
  multiJarUtxos?: string[]
  /** JoinBlaket: the jar that gets the change: the lowest jar of the inputs. */
  multiJarChangeJar?: JarIndex
}
