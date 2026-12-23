import { describe, expect, it } from 'vitest'
import type { Jar } from '@/context/JamWalletInfoContext'
import type { Utxo } from '@/hooks/useQueryUtxos'
import { sweepSelection, unspendableSweepUtxos } from './sweep'

const coin = (id: string, extra: Partial<Utxo> = {}) =>
  ({
    utxo: `${id.repeat(64)}:0`,
    value: 100_000,
    confirmations: 6,
    frozen: false,
    locktime: undefined,
    ...extra,
  }) as Utxo
const jarOf = (utxos: Utxo[]) => ({ jarIndex: 0, utxos }) as unknown as Jar

describe('sweepSelection', () => {
  it('spends every unfrozen coin that is not a bond, and nothing else', () => {
    const jar = jarOf([
      coin('a', { value: 569_116_197 }),
      coin('b', { value: 361_145_611, frozen: true }),
      coin('c', { value: 20_267_786, frozen: true }),
      coin('d', { value: 5_000, locktime: '2020-01-01 00:00:00' }), // expired bond, unfrozen
      coin('e', { value: 7_000, locktime: '2111-01-01 00:00:00', frozen: true }), // locked bond
    ])

    expect(sweepSelection(jar)).toEqual({
      ids: [coin('a').utxo],
      amount: 569_116_197,
      frozenCount: 2,
      frozenAmount: 381_413_397,
      jarIndexes: [0],
    })
  })

  it('is empty without a jar or without spendable coins', () => {
    expect(sweepSelection(undefined)).toEqual({
      ids: [],
      amount: 0,
      frozenCount: 0,
      frozenAmount: 0,
      jarIndexes: [],
    })
    expect(sweepSelection(jarOf([coin('a', { frozen: true })])).ids).toEqual([])
  })
})

describe('sweepSelection over several jars (multi-jar direct send)', () => {
  it('takes every unfrozen, confirmed, non-bond coin of the jars, lowest jar first', () => {
    const jar4 = { jarIndex: 4, utxos: [coin('e', { value: 4 })] } as unknown as Jar
    const jar2 = {
      jarIndex: 2,
      utxos: [coin('c', { value: 2 }), coin('d', { value: 7, confirmations: 0 })],
    } as unknown as Jar
    const jar0 = jarOf([
      coin('a', { value: 1 }),
      coin('b', { value: 9, locktime: '2020-01-01 00:00:00' }), // expired bond: never
      coin('f', { value: 8, frozen: true }),
    ])

    const selection = sweepSelection([jar4, jar2, jar0], { multiJar: true })

    expect(selection.ids).toEqual([coin('a').utxo, coin('c').utxo, coin('e').utxo])
    expect(selection.amount).toBe(7)
    expect(selection.jarIndexes).toEqual([0, 2, 4])
    expect(unspendableSweepUtxos([jar0, jar2], [coin('a').utxo, coin('d').utxo], { multiJar: true })).toEqual([
      coin('d').utxo,
    ])
    // the young coin is fine for a single-jar sweep
    expect(sweepSelection(jar2).ids).toEqual([coin('c').utxo, coin('d').utxo])
  })
})

describe('unspendableSweepUtxos', () => {
  it('names the pinned coins that are frozen, bonds or gone', () => {
    const jar = jarOf([coin('a'), coin('b', { frozen: true }), coin('d', { locktime: '2020-01-01 00:00:00' })])
    const gone = `${'f'.repeat(64)}:3`

    expect(unspendableSweepUtxos(jar, [coin('a').utxo, coin('b').utxo, coin('d').utxo, gone])).toEqual([
      coin('b').utxo,
      coin('d').utxo,
      gone,
    ])
    expect(unspendableSweepUtxos(jar, [coin('a').utxo])).toEqual([])
    expect(unspendableSweepUtxos(jar, undefined)).toEqual([])
  })
})
