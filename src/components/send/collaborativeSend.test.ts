import { describe, expect, it } from 'vitest'
import { TX_FEE_UNITS } from '@/lib/feeConfig'
import {
  buildCollaborativeSendRequest,
  buildNonCollaborativeSendRequest,
  isMd0MergeOptIn,
  md0MergeInputUtxos,
  multiJarInputUtxos,
} from './collaborativeSend'
import type { SendFormValues } from './types'

const validAddress = 'bcrt1qrnz0thqslhxu86th069r9j6y7ldkgs2tzgf5wx' // regtest eater address

const baseValues = (): SendFormValues => ({
  source: { fromJar: 0 },
  destination: { address: validAddress, fromJar: undefined },
  amount: { isSweep: false, amount: 100_000, sweepAmount: undefined, sweepUtxos: undefined },
  isCoinJoin: true,
  numCollaborators: 4,
  txFee: {
    txFeeUnit: 'blocks',
  },
})

describe('buildCollaborativeSendRequest', () => {
  it('builds request for standard collaborative send', () => {
    const request = buildCollaborativeSendRequest(baseValues())

    expect(request).toEqual({
      mixdepth: 0,
      amount_sats: 100_000,
      counterparties: 4,
      destination: validAddress,
    })
  })

  it('maps sweep to amount_sats=0 and passes the captured utxos as input_utxos', () => {
    const request = buildCollaborativeSendRequest({
      ...baseValues(),
      amount: {
        isSweep: true,
        amount: undefined,
        sweepAmount: 500_000,
        sweepUtxos: ['aaaa'.repeat(16) + ':0', 'bbbb'.repeat(16) + ':1'],
      },
    })

    expect(request.amount_sats).toBe(0)
    expect(request.input_utxos).toEqual(['aaaa'.repeat(16) + ':0', 'bbbb'.repeat(16) + ':1'])
  })

  it('throws when sweeping without any captured utxos', () => {
    expect(() =>
      buildCollaborativeSendRequest({
        ...baseValues(),
        amount: {
          isSweep: true,
          amount: undefined,
          sweepAmount: 500_000,
          sweepUtxos: [],
        },
      }),
    ).toThrow('Missing utxos to sweep.')
  })

  it('passes txfee when txFeeInBlocks is present', () => {
    const request = buildCollaborativeSendRequest({
      ...baseValues(),
      txFee: {
        txFeeUnit: TX_FEE_UNITS.BLOCKS,
        txFeeInBlocks: 3,
      },
    })

    expect(request.txfee).toBe(3)
  })

  it('passes txfee when txFeeInSatsPerVbyte is present', () => {
    const request = buildCollaborativeSendRequest({
      ...baseValues(),
      txFee: {
        txFeeUnit: TX_FEE_UNITS.SATS_PER_VBYTE,
        txFeeInSatsPerVbyte: 1 + 1 / 3,
      },
    })

    expect(request.txfee).toBe(1_334)
  })

  it('throws for invalid destination address', () => {
    expect(() =>
      buildCollaborativeSendRequest({
        ...baseValues(),
        destination: { address: 'invalid', fromJar: undefined },
      }),
    ).toThrow('Invalid bitcoin address.')
  })

  it('throws for invalid number of collaborators', () => {
    expect(() =>
      buildCollaborativeSendRequest({
        ...baseValues(),
        numCollaborators: 0,
      }),
    ).toThrow('Invalid number of collaborators.')
  })

  it('throws for invalid source jars', () => {
    expect(() =>
      buildCollaborativeSendRequest({
        ...baseValues(),
        source: { fromJar: undefined },
      } as unknown as SendFormValues),
    ).toThrow('Invalid source jar.')

    expect(() =>
      buildCollaborativeSendRequest({
        ...baseValues(),
        source: { fromJar: -1 },
      }),
    ).toThrow('Invalid source jar.')
  })

  it('throws for invalid send amounts', () => {
    expect(() =>
      buildCollaborativeSendRequest({
        ...baseValues(),
        amount: { isSweep: false, amount: 0, sweepAmount: undefined, sweepUtxos: undefined },
      }),
    ).toThrow('Invalid amount.')

    expect(() =>
      buildCollaborativeSendRequest({
        ...baseValues(),
        amount: { isSweep: false, amount: 1.5, sweepAmount: undefined, sweepUtxos: undefined },
      }),
    ).toThrow('Invalid amount.')
  })

  it('throws for invalid transaction fees', () => {
    expect(() =>
      buildCollaborativeSendRequest({
        ...baseValues(),
        txFee: {
          txFeeUnit: TX_FEE_UNITS.SATS_PER_VBYTE,
          txFeeInSatsPerVbyte: 0,
        },
      }),
    ).toThrow('Invalid transaction fee.')
  })
})

describe('buildNonCollaborativeSendRequest', () => {
  it('builds request for standard direct send', () => {
    const request = buildNonCollaborativeSendRequest({
      ...baseValues(),
      isCoinJoin: false,
    })

    expect(request).toEqual({
      amount_sats: 100_000,
      destination: validAddress,
      mixdepth: 0,
      txfee: undefined,
    })
  })

  it('maps sweep direct sends to amount_sats=0 and passes the captured utxos as input_utxos', () => {
    const request = buildNonCollaborativeSendRequest({
      ...baseValues(),
      isCoinJoin: false,
      amount: {
        isSweep: true,
        amount: undefined,
        sweepAmount: 500_000,
        sweepUtxos: ['aaaa'.repeat(16) + ':0'],
      },
    })

    expect(request.amount_sats).toBe(0)
    expect(request.input_utxos).toEqual(['aaaa'.repeat(16) + ':0'])
  })

  it('throws for direct-send sweep without any captured utxos', () => {
    expect(() =>
      buildNonCollaborativeSendRequest({
        ...baseValues(),
        isCoinJoin: false,
        amount: {
          isSweep: true,
          amount: undefined,
          sweepAmount: 500_000,
          sweepUtxos: [],
        },
      }),
    ).toThrow('Missing utxos to sweep.')
  })

  it('passes direct-send txfee values', () => {
    expect(
      buildNonCollaborativeSendRequest({
        ...baseValues(),
        isCoinJoin: false,
        txFee: {
          txFeeUnit: TX_FEE_UNITS.BLOCKS,
          txFeeInBlocks: 2,
        },
      }).txfee,
    ).toBe(2)

    expect(
      buildNonCollaborativeSendRequest({
        ...baseValues(),
        isCoinJoin: false,
        txFee: {
          txFeeUnit: TX_FEE_UNITS.SATS_PER_VBYTE,
          txFeeInSatsPerVbyte: 1.25,
        },
      }).txfee,
    ).toBe(1_250)
  })

  it('throws for invalid direct-send input', () => {
    expect(() =>
      buildNonCollaborativeSendRequest({
        ...baseValues(),
        isCoinJoin: false,
        amount: undefined,
      } as unknown as SendFormValues),
    ).toThrow('Invalid amount given.')

    expect(() =>
      buildNonCollaborativeSendRequest({
        ...baseValues(),
        isCoinJoin: false,
        destination: { address: 'invalid', fromJar: undefined },
      }),
    ).toThrow('Invalid bitcoin address given.')

    expect(() =>
      buildNonCollaborativeSendRequest({
        ...baseValues(),
        isCoinJoin: false,
        source: { fromJar: undefined },
      } as unknown as SendFormValues),
    ).toThrow('Invalid source jar given.')

    expect(() =>
      buildNonCollaborativeSendRequest({
        ...baseValues(),
        isCoinJoin: false,
        amount: {
          isSweep: true,
          amount: 100_000,
          sweepAmount: 500_000,
        },
      } as unknown as SendFormValues),
    ).toThrow('Invalid amount given for sweep.')
  })
})

describe('JoinBlaket: jar 0 merge opt-in', () => {
  const coins = ['a'.repeat(64) + ':0', 'b'.repeat(64) + ':1', 'c'.repeat(64) + ':0']

  it('sends no input set by default nor when unticked', () => {
    expect(buildCollaborativeSendRequest(baseValues()).input_utxos).toBeUndefined()
    expect(
      buildCollaborativeSendRequest({ ...baseValues(), allowMd0Merge: false, md0MergeUtxos: coins }).input_utxos,
    ).toBeUndefined()
  })

  it('spends exactly all the selected jar 0 coins when ticked, whatever the amount', () => {
    const request = buildCollaborativeSendRequest({ ...baseValues(), allowMd0Merge: true, md0MergeUtxos: coins })
    expect(request).toMatchObject({ mixdepth: 0, amount_sats: 100_000, input_utxos: coins })
    expect(request).not.toHaveProperty('allow_mixdepth_zero_merge')
  })

  it('falls back to automatic selection without coins (e.g. an engine before 0.45.0-xbt2)', () => {
    expect(buildCollaborativeSendRequest({ ...baseValues(), allowMd0Merge: true }).input_utxos).toBeUndefined()
    expect(
      buildCollaborativeSendRequest({ ...baseValues(), allowMd0Merge: true, md0MergeUtxos: [] }).input_utxos,
    ).toBeUndefined()
  })

  it('is never used from another jar, for a sweep or without CoinJoin', () => {
    expect(
      buildCollaborativeSendRequest({
        ...baseValues(),
        source: { fromJar: 1 },
        allowMd0Merge: true,
        md0MergeUtxos: coins,
      }).input_utxos,
    ).toBeUndefined()
    const sweepUtxos = ['d'.repeat(64) + ':0']
    expect(
      buildCollaborativeSendRequest({
        ...baseValues(),
        amount: { isSweep: true, amount: undefined, sweepAmount: 5_000, sweepUtxos },
        allowMd0Merge: true,
        md0MergeUtxos: coins,
      }).input_utxos,
    ).toEqual(sweepUtxos)
    expect(md0MergeInputUtxos({ ...baseValues(), isCoinJoin: false, allowMd0Merge: true, md0MergeUtxos: coins })).toBe(
      undefined,
    )
    expect(isMd0MergeOptIn({ ...baseValues(), isCoinJoin: false, allowMd0Merge: true })).toBe(false)
  })
})

describe('JoinBlaket: direct send with coins of several jars', () => {
  const ids = ['aa'.repeat(32) + ':0', 'cc'.repeat(32) + ':1', 'ee'.repeat(32) + ':0']
  const multiJar = (extra: Partial<SendFormValues> = {}): SendFormValues => ({
    ...baseValues(),
    isCoinJoin: false,
    numCollaborators: undefined,
    source: { fromJar: 2 },
    allowMultiJar: true,
    multiJarIndexes: [0, 4],
    multiJarUtxos: ids,
    multiJarChangeJar: 0,
    ...extra,
  })

  it('spends every pinned coin, flags multi_jar and sends the change to the lowest jar', () => {
    expect(buildNonCollaborativeSendRequest(multiJar())).toEqual({
      amount_sats: 100_000,
      destination: validAddress,
      mixdepth: 0,
      txfee: undefined,
      input_utxos: ids,
      multi_jar: true,
    })
  })

  it('sweeps the same pinned coins', () => {
    const request = buildNonCollaborativeSendRequest(
      multiJar({ amount: { isSweep: true, amount: undefined, sweepAmount: 300_000, sweepUtxos: ids } }),
    )
    expect(request).toMatchObject({ amount_sats: 0, input_utxos: ids, multi_jar: true, mixdepth: 0 })
  })

  it('is a plain single-jar send when unticked or without coins', () => {
    for (const values of [multiJar({ allowMultiJar: false }), multiJar({ multiJarUtxos: [] })]) {
      expect(multiJarInputUtxos(values)).toBeUndefined()
    }
    const plain = buildNonCollaborativeSendRequest(multiJar({ allowMultiJar: false }))
    expect(plain).not.toHaveProperty('multi_jar')
    expect(plain).toMatchObject({ mixdepth: 2, input_utxos: undefined })
    const plainCoinjoin = buildCollaborativeSendRequest(
      multiJar({ isCoinJoin: true, numCollaborators: 4, allowMultiJar: false }),
    )
    expect(plainCoinjoin).not.toHaveProperty('multi_jar')
    expect(plainCoinjoin).toMatchObject({ mixdepth: 2, input_utxos: undefined })
  })

  it('needs the change jar', () => {
    expect(() => buildNonCollaborativeSendRequest(multiJar({ multiJarChangeJar: undefined }))).toThrow(/change jar/u)
  })
})

describe('JoinBlaket: CoinJoin with coins of several jars', () => {
  const ids = ['aa'.repeat(32) + ':0', 'cc'.repeat(32) + ':1', 'ee'.repeat(32) + ':0']
  const multiJarCoinjoin = (extra: Partial<SendFormValues> = {}): SendFormValues => ({
    ...baseValues(),
    isCoinJoin: true,
    numCollaborators: 4,
    source: { fromJar: 2 },
    allowMultiJar: true,
    multiJarIndexes: [0, 4],
    multiJarUtxos: ids,
    multiJarChangeJar: 0,
    ...extra,
  })

  it('spends exactly the pinned coins, flags multi_jar, change to the lowest jar', () => {
    expect(buildCollaborativeSendRequest(multiJarCoinjoin())).toEqual({
      mixdepth: 0,
      amount_sats: 100_000,
      counterparties: 4,
      destination: validAddress,
      txfee: undefined,
      input_utxos: ids,
      multi_jar: true,
    })
  })

  it('sweeps the same pinned coins', () => {
    const request = buildCollaborativeSendRequest(
      multiJarCoinjoin({ amount: { isSweep: true, amount: undefined, sweepAmount: 300_000, sweepUtxos: ids } }),
    )
    expect(request).toMatchObject({ amount_sats: 0, input_utxos: ids, multi_jar: true, mixdepth: 0 })
  })

  it('wins over the jar 0 merge and needs the change jar', () => {
    const request = buildCollaborativeSendRequest(
      multiJarCoinjoin({ source: { fromJar: 0 }, allowMd0Merge: true, md0MergeUtxos: ['bb'.repeat(32) + ':0'] }),
    )
    expect(request.input_utxos).toEqual(ids)
    expect(() => buildCollaborativeSendRequest(multiJarCoinjoin({ multiJarChangeJar: undefined }))).toThrow(
      /change jar/u,
    )
  })
})

describe('JoinBlaket xbt19: change of coins of several jars to the Apricot address shown', () => {
  const ids = ['cc'.repeat(32) + ':1', 'dd'.repeat(32) + ':0']
  const apricot = 'bcrt1qapricotchange0000000000000000000000000'
  const values = (extra: Partial<SendFormValues> = {}): SendFormValues => ({
    ...baseValues(),
    isCoinJoin: false,
    numCollaborators: undefined,
    source: { fromJar: 3 },
    allowMultiJar: true,
    multiJarIndexes: [2],
    multiJarUtxos: ids,
    multiJarChangeJar: 2,
    multiJarChangeAddress: apricot,
    ...extra,
  })

  it('a direct send passes exactly the shown address as change_address (mixdepth stays the lowest jar)', () => {
    expect(buildNonCollaborativeSendRequest(values())).toEqual({
      amount_sats: 100_000,
      destination: validAddress,
      mixdepth: 2,
      txfee: undefined,
      input_utxos: ids,
      multi_jar: true,
      change_address: apricot,
    })
  })

  it('a CoinJoin passes it too', () => {
    expect(buildCollaborativeSendRequest(values({ isCoinJoin: true, numCollaborators: 3 }))).toMatchObject({
      mixdepth: 2,
      input_utxos: ids,
      multi_jar: true,
      change_address: apricot,
    })
  })

  it('a sweep of the picked coins has no amount and spends exactly them', () => {
    const request = buildNonCollaborativeSendRequest(
      values({ amount: { isSweep: true, amount: undefined, sweepAmount: 240_000, sweepUtxos: ids } }),
    )
    expect(request).toMatchObject({ amount_sats: 0, input_utxos: ids, multi_jar: true })
  })

  it('without an address (one jar picked, or an older engine) no change_address is sent', () => {
    expect(buildNonCollaborativeSendRequest(values({ multiJarChangeAddress: undefined }))).not.toHaveProperty(
      'change_address',
    )
    expect(buildNonCollaborativeSendRequest(values({ allowMultiJar: false }))).not.toHaveProperty('change_address')
  })
})
