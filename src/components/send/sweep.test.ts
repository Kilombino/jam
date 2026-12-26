import { describe, expect, it } from 'vitest'
import type { Jar } from '@/context/JamWalletInfoContext'
import type { Utxo } from '@/hooks/useQueryUtxos'
import { multiJarCoinBlock, multiJarSelection, sweepSelection, unspendableSweepUtxos } from './sweep'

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

const xbt19Jars = () => [
  { jarIndex: 3, utxos: [coin('d', { value: 30 }), coin('g', { value: 5, confirmations: 2 })] } as unknown as Jar,
  { jarIndex: 1, utxos: [coin('b', { value: 10 }), coin('c', { value: 20, frozen: true })] } as unknown as Jar,
  jarOf([coin('a', { value: 1 }), coin('z', { value: 99, locktime: '2030-01-01 00:00:00' })]),
]

describe('JoinBlaket xbt19: multiJarSelection (coin control across jars, no freezing)', () => {
  it('spends every eligible coin of the chosen jars unless left out', () => {
    expect(multiJarSelection(xbt19Jars()).ids).toEqual([coin('a').utxo, coin('b').utxo, coin('d').utxo, coin('g').utxo])
    const picked = multiJarSelection(xbt19Jars(), {}, [coin('a').utxo, coin('d').utxo])
    expect(picked.ids).toEqual([coin('b').utxo, coin('g').utxo])
    expect(picked.amount).toBe(15)
    expect(picked.jarIndexes).toEqual([1, 3])
  })

  it('never picks a frozen coin, a bond or a coin without the confirmations, whatever is excluded', () => {
    const selection = multiJarSelection(xbt19Jars(), { minConfirmations: 5 }, [coin('a').utxo])
    expect(selection.ids).toEqual([coin('b').utxo, coin('d').utxo])
    expect(selection.ids).not.toContain(coin('c').utxo)
    expect(selection.ids).not.toContain(coin('z').utxo)
    expect(multiJarCoinBlock(coin('c', { frozen: true }))).toBe('frozen')
    expect(multiJarCoinBlock(coin('z', { locktime: '2020-01-01 00:00:00' }))).toBe('bond')
    expect(multiJarCoinBlock(coin('g', { confirmations: 2 }), { minConfirmations: 5 })).toBe('unconfirmed')
    expect(multiJarCoinBlock(coin('g', { confirmations: 0 }))).toBe('unconfirmed')
    expect(multiJarCoinBlock(coin('b'))).toBeUndefined()
  })

  it('a pick from one jar spans one jar; leaving everything out spends nothing', () => {
    expect(multiJarSelection(xbt19Jars(), {}, [coin('a').utxo, coin('b').utxo]).jarIndexes).toEqual([3])
    const none = multiJarSelection(xbt19Jars(), {}, [coin('a').utxo, coin('b').utxo, coin('d').utxo, coin('g').utxo])
    expect(none.ids).toEqual([])
    expect(none.jarIndexes).toEqual([])
  })
})
