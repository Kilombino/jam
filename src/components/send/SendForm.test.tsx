import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { AddressSummary, Jar } from '@/context/JamWalletInfoContext'
import type { BalanceSummary } from '@/lib/balanceSummary'
import type { JamFeeConfigValues } from '@/lib/feeConfig'
import { flushActUpdates } from '@/test/flushActUpdates'
import { SendForm } from './SendForm'

const h = vi.hoisted(() => {
  const DEFAULT_NEW_DUMMY_ADDRESS_0 = 'bcrt1q6rz28mcfaxtmd6v789l9rrlrusdprr9pz3cppk'
  const DEFAULT_SCAN_DUMMY_ADDRESS_1 = 'bcrt1qt5yxk3xzrx66q9wd5sdyynklqynqcyf7uh74j3'
  return {
    DEFAULT_NEW_DUMMY_ADDRESS_0,
    DEFAULT_SCAN_DUMMY_ADDRESS_1,
    getaddressResult: {
      data: { address: DEFAULT_NEW_DUMMY_ADDRESS_0 },
      error: undefined as { message: string } | undefined,
    },
    toastSuccess: vi.fn<(message: string) => void>(),
    toastError: vi.fn<(message: string) => void>(),
    hasOrders: true,
    orderbookIsLoading: false,
    orderbookError: false,
    orderbookData: undefined as { offers: unknown[]; fidelitybonds: unknown[] } | undefined,
    maxCoinjoin: undefined as Record<string, unknown> | undefined,
    maxCoinjoinMerged: undefined as Record<string, unknown> | undefined,
    maxCoinjoinCalls: [] as { parameters: Record<string, unknown>; enabled: boolean }[],
    changeAddress: undefined as string | undefined,
    changeAddressError: false,
    changeAddressCalls: [] as boolean[],
  }
})

vi.mock('@/hooks/useMultiJarChange', () => ({
  useMultiJarChangeAddress: (_wallet: string, _refreshKey: string, enabled: boolean) => {
    h.changeAddressCalls.push(enabled)
    if (!enabled) return { data: undefined, isLoading: false, isError: false }
    return {
      data: h.changeAddress === undefined ? undefined : { address: h.changeAddress, mixdepth: 0, index: 3 },
      isLoading: h.changeAddress === undefined && !h.changeAddressError,
      isError: h.changeAddressError,
    }
  },
}))

vi.mock('@/hooks/useTakerOutcome', () => ({
  useMaxCoinjoin: (_wallet: string, parameters: Record<string, unknown>, enabled: boolean) => {
    h.maxCoinjoinCalls.push({ parameters, enabled })
    if (!enabled) return { data: undefined }
    const explicit = Array.isArray(parameters.inputUtxos) && parameters.inputUtxos.length > 0
    return { data: explicit ? (h.maxCoinjoinMerged ?? h.maxCoinjoin) : h.maxCoinjoin }
  },
}))

vi.mock('@/hooks/useQueryOrderbook', () => ({
  useQueryOrderbook: () => ({
    hasOrders: h.hasOrders,
    queryResult: {
      data: h.orderbookData,
      isLoading: h.orderbookIsLoading,
      isError: h.orderbookError,
    },
  }),
}))

vi.mock('sonner', () => ({
  toast: {
    success: (message: string) => {
      h.toastSuccess(message)
    },
    error: (message: string) => {
      h.toastError(message)
    },
  },
}))

vi.mock('react-i18next', () => ({
  Trans: ({ i18nKey }: { i18nKey: string }) => <span>{i18nKey}</span>,
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => key + (options ? ' ' + JSON.stringify(options) : ''),
  }),
}))

vi.stubGlobal(
  'ResizeObserver',
  class ResizeObserver {
    observe = vi.fn()
    unobserve = vi.fn()
    disconnect = vi.fn()
  },
)

vi.mock('@/context/JamWalletInfoContext', () => ({
  useDetectNetwork: () => ({ network: 'mainnet' }),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

vi.mock('@/lib/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/utils')>()),
  delayedPromise: () => Promise.resolve(),
}))

vi.mock('../ui/jam/Address', () => ({
  Address: ({ value }: { value?: string }) => <div data-testid="address">{value}</div>,
}))

vi.mock('@/components/ui/jam/Balance', () => ({
  Balance: ({ valueString }: { valueString?: string }) => <div data-testid="balance">{valueString}</div>,
}))

vi.mock('../ui/jam/SelectableJar', () => ({
  SelectableJar: ({ name, onSelect, disabled }: { name?: string; onSelect?: () => void; disabled?: boolean }) => (
    <button onClick={onSelect} disabled={disabled}>
      {name}
    </button>
  ),
}))

vi.mock('@/components/send/SendCoinjoinPreconditionAlert', () => ({
  SendCoinjoinPreconditionAlert: () => <div data-testid="precondition-alert" />,
}))

vi.mock('./TxFeeForm', () => ({
  TxFeeForm: () => <div data-testid="tx-fee-form" />,
}))

vi.mock('@/components/ui/QrScannerDialog', () => ({
  default: ({
    open,
    onScan,
  }: {
    open?: boolean
    onScan?: (r: { address: string; amount?: number; message?: string }) => void
  }) =>
    open ? (
      <button data-testid="qr-scan" onClick={() => onScan?.({ address: 'bc1qscan', amount: 0.001, message: 'note' })}>
        scan
      </button>
    ) : null,
}))

vi.mock('./JarSelectorDialog', () => ({
  default: ({ open, onConfirm }: { open?: boolean; onConfirm?: (jarIndex: number) => void }) =>
    open ? (
      <button data-testid="jar-confirm" onClick={() => void onConfirm?.(1)}>
        confirm-jar
      </button>
    ) : null,
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/jm', () => ({
  getaddress: () => Promise.resolve(h.getaddressResult),
}))

// Reads the `amount` slice of the debug panel's `values:` JSON dump (only
// rendered when `debug` is set), typed just enough for the sweep assertions.
const readDebugAmountValues = (): { isSweep?: boolean; sweepUtxos?: string[] } => {
  const valuesJson = screen.getByText('values:').nextElementSibling?.textContent ?? '{}'
  const parsed = JSON.parse(valuesJson) as { amount?: { isSweep?: boolean; sweepUtxos?: string[] } }
  return parsed.amount ?? {}
}

const amountInput = () => screen.getByPlaceholderText<HTMLInputElement>('send.placeholder_amount_input')
const submitButton = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!
const md0MergeOptIn = () => screen.getByLabelText('send.max_coinjoin.md0_merge_label')
const coin = (tag: string, extra: Record<string, unknown> = {}) => ({
  utxo: tag.repeat(64) + ':0',
  value: 300_000,
  confirmations: 10,
  frozen: false,
  locktime: undefined,
  ...extra,
})
// The max-coinjoin queries other than the multi-jar one (JoinBlaket xbt5).
const md0MaxCalls = () => h.maxCoinjoinCalls.filter((it) => it.parameters.multiJar !== true)
const readMd0MergeUtxos = () => {
  const valuesJson = screen.getByText('values:').nextElementSibling?.textContent ?? '{}'
  return (JSON.parse(valuesJson) as { md0MergeUtxos?: string[] }).md0MergeUtxos
}

const readSweep = () => {
  const valuesJson = screen.getByText('values:').nextElementSibling?.textContent ?? '{}'
  return (JSON.parse(valuesJson) as { amount?: { isSweep?: boolean; sweepAmount?: number; sweepUtxos?: string[] } })
    .amount
}
const jarWith = (base: Jar[], utxos: Record<string, unknown>[]) => [{ ...base[0], utxos }, base[1]] as unknown as Jar[]

const readMulti = () => {
  const valuesJson = screen.getByText('values:').nextElementSibling?.textContent ?? '{}'
  return JSON.parse(valuesJson) as {
    multiJarUtxos?: string[]
    multiJarChangeJar?: number
    multiJarChangeAddress?: string
    multiJarExcludedUtxos?: string[]
    amount?: { sweepUtxos?: string[]; sweepAmount?: number; isSweep?: boolean }
  }
}

const directSendFromJar1 = async () => {
  fireEvent.click(screen.getByText('Jar 1'))
  fireEvent.click(screen.getByText('send.sending_options'))
  await flushActUpdates()
  fireEvent.click(screen.getByLabelText('send.toggle_coinjoin'))
  await flushActUpdates()
}

const threeJars = (mockJars: Jar[]) =>
  [
    {
      ...mockJars[0],
      utxos: [
        coin('a', { value: 100_000 }),
        coin('b', { value: 5_000_000, locktime: '2020-01-01 00:00:00' }), // expired bond: never
        coin('f', { value: 70_000, frozen: true }),
      ],
    },
    { ...mockJars[1], utxos: [coin('c', { value: 200_000 }), coin('d', { value: 1_000, confirmations: 0 })] },
    { ...mockJars[1], jarIndex: 2, name: 'Jar 2', utxos: [coin('e', { value: 300_000 })] },
  ] as unknown as Jar[]

const selectJar0AndType = async (amount: string) => {
  fireEvent.click(screen.getByText('Jar 0'))
  fireEvent.change(screen.getByPlaceholderText('send.placeholder_amount_input'), { target: { value: amount } })
  await flushActUpdates()
}

// JoinBlaket xbt19 helpers
const fourJars = (base: Jar[]) =>
  [
    ...threeJars(base),
    {
      ...base[1],
      jarIndex: 2,
      name: 'Jar 2',
      utxos: [coin('e', { value: 300_000 }), coin('h', { value: 40_000 }), coin('k', { value: 70_000, frozen: true })],
    },
  ].filter((_jar, index) => index !== 2) as unknown as Jar[]
// direct send from Jar 2 with Jar 1 ticked: Apricot (jar 0) is neither source nor ticked
const fromJar2WithJar1 = async () => {
  fireEvent.click(screen.getByText('Jar 2'))
  fireEvent.click(screen.getByText('send.sending_options'))
  await flushActUpdates()
  fireEvent.click(screen.getByLabelText('send.toggle_coinjoin'))
  await flushActUpdates()
  fireEvent.click(screen.getByLabelText('send.multi_jar.label'))
  await flushActUpdates()
  fireEvent.click(screen.getByTestId('multi-jar-jar-1'))
  await flushActUpdates()
}
const dialogCheckbox = (tag: string) =>
  document.querySelector<HTMLButtonElement>(
    `[data-testid="multi-jar-utxo-checkbox"][data-utxo="${CSS.escape(coin(tag).utxo)}"]`,
  )!

describe('SendForm', () => {
  const mockJars = [
    {
      jarIndex: 0,
      name: 'Jar 0',
      color: '#000',
      balanceSummary: {
        calculatedAvailableBalanceInSats: 4900,
        calculatedTotalBalanceInSats: 5000,
        calculatedFrozenOrLockedBalanceInSats: 100,
      },
      utxos: [],
    },
    {
      jarIndex: 1,
      name: 'Jar 1',
      color: '#111',
      balanceSummary: {
        calculatedAvailableBalanceInSats: 0,
        calculatedTotalBalanceInSats: 0,
        calculatedFrozenOrLockedBalanceInSats: 0,
      },
      utxos: [],
    },
  ] as unknown as Jar[]

  const mockAddressSummary: AddressSummary = {}
  const mockBalanceSummary = { calculatedTotalBalanceInSats: 5000 } as unknown as BalanceSummary
  const mockFeeConfigValues = {
    txFeeFactor: 0.1,
    maxCjAbsoluteFee: 100,
    txFee: { txFeeUnit: 'blocks', txFeeInBlocks: 3, txFeeInSatsPerVbyte: undefined },
  } as unknown as JamFeeConfigValues

  const renderForm = (extra?: { disabled?: boolean; debug?: boolean; jars?: Jar[] }) =>
    render(
      <SendForm
        onSubmit={vi.fn()}
        walletFileName="test.jmdat"
        jars={extra?.jars ?? mockJars}
        walletBalanceSummary={mockBalanceSummary}
        addressSummary={mockAddressSummary}
        feeConfigValues={mockFeeConfigValues}
        disabled={extra?.disabled}
        debug={extra?.debug}
      />,
    )

  beforeEach(() => {
    vi.clearAllMocks()
    h.getaddressResult = { data: { address: h.DEFAULT_NEW_DUMMY_ADDRESS_0 }, error: undefined }
    h.toastSuccess = vi.fn<(message: string) => void>()
    h.toastError = vi.fn<(message: string) => void>()
    h.hasOrders = true
    h.orderbookIsLoading = false
    h.orderbookError = false
    h.orderbookData = undefined
    h.maxCoinjoin = undefined
    h.maxCoinjoinMerged = undefined
    h.maxCoinjoinCalls = []
    h.changeAddress = 'bcrt1qapricotchange0000000000000000000000000'
    h.changeAddressError = false
    h.changeAddressCalls = []
  })

  it('renders the core fields', () => {
    renderForm()
    expect(screen.getByText('send.label_source_jar')).toBeInTheDocument()
    expect(screen.getByText('send.label_recipient')).toBeInTheDocument()
    expect(screen.getByText('send.label_amount_input')).toBeInTheDocument()
  })

  it('selects a source jar', async () => {
    renderForm()

    fireEvent.click(screen.getByRole('button', { name: 'Jar 0' }))

    expect(screen.getByRole('button', { name: 'Jar 0' })).toBeInTheDocument()

    await flushActUpdates()
  })

  it('enables sweep, then clears it, then reselecting the jar resets sweep', async () => {
    renderForm({
      jars: [{ ...mockJars[0], utxos: [coin('a', { value: 4900 })] }, mockJars[1]] as unknown as Jar[],
    })

    expect(document.querySelector('#send-amount-sweep-from-jar')?.parentElement).toHaveClass('hidden')
    expect(screen.queryByTestId('balance')).not.toBeInTheDocument()

    const sweepButtonBefore = document.querySelector('#btn-sweep-trigger')
    expect(sweepButtonBefore).not.toBeEnabled()
    expect(sweepButtonBefore?.parentElement).not.toHaveClass('hidden')

    const sweepClearButtonBefore = document.querySelector('#btn-sweep-clear-trigger')
    expect(sweepClearButtonBefore).not.toBeEnabled()
    expect(sweepClearButtonBefore?.parentElement).toHaveClass('hidden')

    fireEvent.click(screen.getByRole('button', { name: 'Jar 0' }))

    const sweepButtonAfterJarSelect = document.querySelector('#btn-sweep-trigger')
    expect(sweepButtonAfterJarSelect).toBeEnabled()
    expect(sweepButtonAfterJarSelect?.parentElement).not.toHaveClass('hidden')

    const sweepClearButtonAfterJarSelect = document.querySelector('#btn-sweep-clear-trigger')
    expect(sweepClearButtonAfterJarSelect).not.toBeEnabled()

    fireEvent.click(document.querySelector('#btn-sweep-trigger')!)

    expect(document.querySelector('#send-amount-sweep-from-jar')?.parentElement).not.toHaveClass('hidden')
    expect(await screen.findByTestId('balance')).toBeInTheDocument()
    expect(await screen.findByTestId('balance')).toHaveTextContent(
      '' + mockJars[0].balanceSummary.calculatedAvailableBalanceInSats,
    )

    const sweepButtonAfterTrigger = document.querySelector('#btn-sweep-trigger')
    expect(sweepButtonAfterTrigger).not.toBeEnabled()
    expect(sweepButtonAfterTrigger?.parentElement).toHaveClass('hidden')

    const sweepClearButtonAfterSweepTrigger = document.querySelector('#btn-sweep-clear-trigger')
    expect(sweepClearButtonAfterSweepTrigger).toBeEnabled()
    expect(sweepClearButtonAfterSweepTrigger?.parentElement).not.toHaveClass('hidden')

    // reselect the same jar while sweep is active -> hits the sweep-reset branch
    fireEvent.click(screen.getByRole('button', { name: 'Jar 0' }))

    fireEvent.click(document.querySelector('#btn-sweep-trigger')!)

    expect(document.querySelector('#btn-sweep-trigger')).not.toBeEnabled()
    expect(document.querySelector('#btn-sweep-clear-trigger')).toBeEnabled()
    expect(screen.queryByTestId('balance')).toBeInTheDocument()

    fireEvent.click(document.querySelector('#btn-sweep-clear-trigger')!)

    expect(document.querySelector('#btn-sweep-trigger')).toBeEnabled()
    expect(document.querySelector('#btn-sweep-clear-trigger')).not.toBeEnabled()
    expect(screen.queryByTestId('balance')).not.toBeInTheDocument()

    await flushActUpdates()
  })

  it('captures the jar’s current unfrozen utxos as sweepUtxos when clicking sweep', async () => {
    const jarsWithUtxos = [
      {
        ...mockJars[0],
        utxos: [
          { utxo: 'aaaa'.repeat(16) + ':0', frozen: false, locktime: undefined },
          { utxo: 'bbbb'.repeat(16) + ':1', frozen: false, locktime: undefined },
          // frozen and timelocked utxos must not be captured
          { utxo: 'cccc'.repeat(16) + ':0', frozen: true, locktime: undefined },
        ],
      },
      mockJars[1],
    ] as unknown as Jar[]

    render(
      <SendForm
        onSubmit={vi.fn()}
        walletFileName="test.jmdat"
        jars={jarsWithUtxos}
        walletBalanceSummary={mockBalanceSummary}
        addressSummary={mockAddressSummary}
        feeConfigValues={mockFeeConfigValues}
        debug
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Jar 0' }))
    fireEvent.click(document.querySelector('#btn-sweep-trigger')!)

    await waitFor(() => {
      const values = readDebugAmountValues()
      expect(values.isSweep).toBe(true)
      expect(values.sweepUtxos).toEqual(['aaaa'.repeat(16) + ':0', 'bbbb'.repeat(16) + ':1'])
    })
  })

  it('clears sweepUtxos when clearing sweep or reselecting the source jar', async () => {
    const jarsWithUtxos = [
      { ...mockJars[0], utxos: [{ utxo: 'aaaa'.repeat(16) + ':0', frozen: false, locktime: undefined }] },
      mockJars[1],
    ] as unknown as Jar[]

    render(
      <SendForm
        onSubmit={vi.fn()}
        walletFileName="test.jmdat"
        jars={jarsWithUtxos}
        walletBalanceSummary={mockBalanceSummary}
        addressSummary={mockAddressSummary}
        feeConfigValues={mockFeeConfigValues}
        debug
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Jar 0' }))
    fireEvent.click(document.querySelector('#btn-sweep-trigger')!)

    await waitFor(() => expect(readDebugAmountValues().sweepUtxos).toEqual(['aaaa'.repeat(16) + ':0']))

    fireEvent.click(document.querySelector('#btn-sweep-clear-trigger')!)

    await waitFor(() => expect(readDebugAmountValues().sweepUtxos).toBeUndefined())
  })

  describe('JoinBlaket: the sweep follows the freeze state of the source jar', () => {
    const renderWith = (jars: Jar[]) => (
      <SendForm
        onSubmit={vi.fn()}
        walletFileName="test.jmdat"
        jars={jars}
        walletBalanceSummary={mockBalanceSummary}
        addressSummary={mockAddressSummary}
        feeConfigValues={mockFeeConfigValues}
        debug
      />
    )

    it('sweeps only unfrozen coins that are not bonds, and the amount is their sum', async () => {
      render(
        renderWith(
          jarWith(mockJars, [
            coin('a', { value: 100_000 }),
            coin('b', { value: 200_000 }),
            coin('c', { value: 300_000, frozen: true }),
            coin('d', { value: 400_000, locktime: 1_700_000_000 }), // expired bond
          ]),
        ),
      )
      fireEvent.click(screen.getByText('Jar 0'))
      fireEvent.click(document.querySelector('#btn-sweep-trigger')!)

      await waitFor(() =>
        expect(readSweep()).toMatchObject({
          isSweep: true,
          sweepAmount: 300_000,
          sweepUtxos: [coin('a').utxo, coin('b').utxo],
        }),
      )
      expect(document.querySelector('#send-amount-sweep-from-jar')).toHaveTextContent('300000')
      expect(screen.getByTestId('frozen-coins-hint')).toHaveTextContent('send.text_frozen_coins_hint')
    })

    it('select -> sweep -> freeze some: amount and pinned coins drop the frozen ones', async () => {
      const coins = [coin('a', { value: 100_000 }), coin('b', { value: 200_000 }), coin('c', { value: 300_000 })]
      const { rerender } = render(renderWith(jarWith(mockJars, coins)))
      fireEvent.click(screen.getByText('Jar 0'))
      fireEvent.click(document.querySelector('#btn-sweep-trigger')!)
      await waitFor(() => expect(readSweep()?.sweepAmount).toBe(600_000))
      expect(screen.queryByTestId('frozen-coins-hint')).not.toBeInTheDocument()

      // Select UTXOs keeps only "b": "a" and "c" get frozen and the wallet info is refetched
      rerender(renderWith(jarWith(mockJars, [{ ...coins[0], frozen: true }, coins[1], { ...coins[2], frozen: true }])))
      await waitFor(() => expect(readSweep()).toMatchObject({ sweepAmount: 200_000, sweepUtxos: [coin('b').utxo] }))
      expect(document.querySelector('#send-amount-sweep-from-jar')).toHaveTextContent('200000')
      expect(screen.getByTestId('frozen-coins-hint')).toBeInTheDocument()

      // and back: unfreezing them again puts them back in the sweep
      rerender(renderWith(jarWith(mockJars, coins)))
      await waitFor(() => expect(readSweep()?.sweepUtxos).toEqual(coins.map((it) => it.utxo)))
      expect(readSweep()?.sweepAmount).toBe(600_000)
    })

    it('ends the sweep when every coin of the jar is frozen', async () => {
      const coins = [coin('a', { value: 100_000 })]
      const { rerender } = render(renderWith(jarWith(mockJars, coins)))
      fireEvent.click(screen.getByText('Jar 0'))
      fireEvent.click(document.querySelector('#btn-sweep-trigger')!)
      await waitFor(() => expect(readSweep()?.isSweep).toBe(true))

      rerender(renderWith(jarWith(mockJars, [{ ...coins[0], frozen: true }])))
      await waitFor(() => expect(readSweep()?.isSweep).toBe(false))
      expect(readSweep()?.sweepUtxos).toBeUndefined()
      expect(document.querySelector('#btn-sweep-trigger')).not.toBeEnabled()
    })
  })

  describe('JoinBlaket: direct send with coins of several jars', () => {
    const renderMulti = (multiJarSupported: boolean) =>
      render(
        <SendForm
          onSubmit={vi.fn()}
          walletFileName="test.jmdat"
          jars={threeJars(mockJars)}
          walletBalanceSummary={mockBalanceSummary}
          addressSummary={mockAddressSummary}
          feeConfigValues={mockFeeConfigValues}
          multiJarSupported={multiJarSupported}
          debug
        />,
      )

    it('is not offered for a CoinJoin nor by an engine without the feature', async () => {
      renderMulti(true)
      fireEvent.click(screen.getByText('Jar 1'))
      await flushActUpdates()
      expect(screen.queryByTestId('multi-jar-opt-in')).not.toBeInTheDocument()

      cleanup()
      renderMulti(false)
      await directSendFromJar1()
      expect(screen.queryByTestId('multi-jar-opt-in')).not.toBeInTheDocument()
    })

    it('pins every unfrozen confirmed coin of the chosen jars, never a bond, change to the lowest jar', async () => {
      renderMulti(true)
      await directSendFromJar1()
      fireEvent.click(screen.getByLabelText('send.multi_jar.label'))
      await flushActUpdates()
      expect(screen.getByText('send.multi_jar.warning')).toBeInTheDocument()
      // only the source jar so far (its confirmed coin)
      expect(readMulti()).toMatchObject({ multiJarUtxos: [coin('c').utxo], multiJarChangeJar: 1 })

      fireEvent.click(screen.getByTestId('multi-jar-jar-0'))
      fireEvent.click(screen.getByTestId('multi-jar-jar-2'))
      await flushActUpdates()
      expect(readMulti()).toMatchObject({
        multiJarUtxos: [coin('a').utxo, coin('c').utxo, coin('e').utxo],
        multiJarChangeJar: 0,
      })
      expect(screen.getByTestId('multi-jar-summary')).toHaveTextContent('send.multi_jar.summary')

      // sweep = the same coins, their sum
      fireEvent.click(document.querySelector('#btn-sweep-trigger')!)
      await waitFor(() =>
        expect(readMulti().amount).toMatchObject({
          sweepUtxos: [coin('a').utxo, coin('c').utxo, coin('e').utxo],
          sweepAmount: 600_000,
        }),
      )

      // unticking goes back to a plain send
      fireEvent.click(screen.getByLabelText('send.multi_jar.label'))
      await flushActUpdates()
      expect(readMulti().multiJarUtxos).toBeUndefined()
    })
  })

  describe('JoinBlaket: CoinJoin with coins of several jars', () => {
    const renderCoinjoin = (multiJarCoinjoinSupported: boolean) =>
      render(
        <SendForm
          onSubmit={vi.fn()}
          walletFileName="test.jmdat"
          jars={threeJars(mockJars).map((jar) =>
            jar.jarIndex === 1
              ? ({ ...jar, utxos: [...jar.utxos, coin('g', { value: 50_000, confirmations: 3 })] } as unknown as Jar)
              : jar,
          )}
          walletBalanceSummary={mockBalanceSummary}
          addressSummary={mockAddressSummary}
          feeConfigValues={mockFeeConfigValues}
          multiJarSupported
          multiJarCoinjoinSupported={multiJarCoinjoinSupported}
          debug
        />,
      )

    it('is offered for a CoinJoin only by an engine with xbt_multi_jar_coinjoin', async () => {
      renderCoinjoin(false)
      fireEvent.click(screen.getByText('Jar 1'))
      await flushActUpdates()
      expect(screen.queryByTestId('multi-jar-opt-in')).not.toBeInTheDocument()
      cleanup()
      renderCoinjoin(true)
      fireEvent.click(screen.getByText('Jar 1'))
      await flushActUpdates()
      expect(screen.getByTestId('multi-jar-opt-in')).toBeInTheDocument()
    })

    it('pins the coins with the CoinJoin confirmations, warns and asks the max for exactly them', async () => {
      h.maxCoinjoin = { mixdepth: 1, max_sendable: 190_000, max_selectable: 200_000, limited_by: 'balance' }
      renderCoinjoin(true)
      fireEvent.click(screen.getByText('Jar 1'))
      await flushActUpdates()
      fireEvent.click(screen.getByLabelText('send.multi_jar.label'))
      await flushActUpdates()
      expect(screen.getByText('send.multi_jar.warning_coinjoin')).toBeInTheDocument()
      fireEvent.click(screen.getByTestId('multi-jar-jar-0'))
      fireEvent.click(screen.getByTestId('multi-jar-jar-2'))
      await flushActUpdates()
      // 'd' (unconfirmed) and 'g' (3 confirmations) are too young for a CoinJoin; the bond never
      expect(readMulti()).toMatchObject({
        multiJarUtxos: [coin('a').utxo, coin('c').utxo, coin('e').utxo],
        multiJarChangeJar: 0,
      })
      expect(screen.getByTestId('multi-jar-summary')).toHaveTextContent('send.multi_jar.summary_coinjoin')
      const multiCall = h.maxCoinjoinCalls.findLast((c) => c.parameters.multiJar === true && c.enabled)
      expect(multiCall?.parameters).toMatchObject({
        mixdepth: 0,
        inputUtxos: [coin('a').utxo, coin('c').utxo, coin('e').utxo],
        multiJar: true,
      })
    })
  })

  describe('JoinBlaket xbt19: coin control across jars, change to Apricot at the shown address', () => {
    const APRICOT = 'bcrt1qapricotchange0000000000000000000000000'
    const renderXbt19 = (
      extra: { change?: boolean; labelButton?: boolean; onSubmit?: () => void; coinjoin?: boolean } = {},
    ) =>
      render(
        <SendForm
          onSubmit={extra.onSubmit ?? vi.fn()}
          walletFileName="test.jmdat"
          jars={fourJars(mockJars)}
          walletBalanceSummary={mockBalanceSummary}
          addressSummary={mockAddressSummary}
          feeConfigValues={mockFeeConfigValues}
          multiJarSupported
          multiJarCoinjoinSupported
          multiJarChangeSupported={extra.change ?? true}
          sourceJarLabelButton={
            extra.labelButton
              ? (_errors, openMultiJarCoins) => (
                  <button type="button" data-testid="label-select-utxos" onClick={openMultiJarCoins}>
                    {openMultiJarCoins === undefined ? 'per-jar' : 'all-jars'}
                  </button>
                )
              : undefined
          }
          debug
        />,
      )
    it('sends the change of coins of two jars to Apricot, at the address the engine gave, from any source', async () => {
      renderXbt19()
      await fromJar2WithJar1()
      expect(readMulti()).toMatchObject({
        multiJarUtxos: [coin('c').utxo, coin('e').utxo, coin('h').utxo],
        multiJarChangeJar: 1, // the request's mixdepth: lowest jar of the inputs
        multiJarChangeAddress: APRICOT,
      })
      expect(screen.getByTestId('multi-jar-change-address')).toHaveTextContent(APRICOT)
      expect(screen.getByTestId('multi-jar-change')).toHaveTextContent('send.multi_jar.change_to_jar {"jar":"Jar 0"}')
      expect(screen.getByTestId('multi-jar-summary')).toHaveTextContent('send.multi_jar.summary_jars')
      expect(screen.getByTestId('multi-jar-summary')).toHaveTextContent('"jars":"Jar 1 + Jar 2"')
      expect(h.changeAddressCalls.at(-1)).toBe(true)
    })

    it('"Select UTXOs" lists the coins of every chosen jar, by jar, and spends exactly the picked ones', async () => {
      renderXbt19({ labelButton: true })
      expect(screen.getByTestId('label-select-utxos')).toHaveTextContent('per-jar')
      await fromJar2WithJar1()
      expect(screen.getByTestId('label-select-utxos')).toHaveTextContent('all-jars')
      fireEvent.click(screen.getByTestId('label-select-utxos'))
      await flushActUpdates()
      expect(screen.getByTestId('multi-jar-utxo-dialog')).toBeInTheDocument()
      expect(screen.getByTestId('multi-jar-utxo-jar-1')).toBeInTheDocument()
      expect(screen.getByTestId('multi-jar-utxo-jar-2')).toBeInTheDocument()
      expect(screen.queryByTestId('multi-jar-utxo-jar-0')).not.toBeInTheDocument()
      // frozen and unconfirmed coins are listed but cannot be picked
      expect(dialogCheckbox('k')).toBeDisabled()
      expect(dialogCheckbox('d')).toBeDisabled()
      expect(dialogCheckbox('e')).toHaveAttribute('data-state', 'checked')
      // keep only the small coins of Jar 2 and the one of Jar 1: leave out 'e'
      fireEvent.click(dialogCheckbox('e'))
      await flushActUpdates()
      fireEvent.click(screen.getByTestId('multi-jar-utxo-dialog-apply'))
      await flushActUpdates()
      expect(screen.queryByTestId('multi-jar-utxo-dialog')).not.toBeInTheDocument()
      expect(readMulti()).toMatchObject({
        multiJarUtxos: [coin('c').utxo, coin('h').utxo],
        multiJarExcludedUtxos: [coin('e').utxo],
        multiJarChangeAddress: APRICOT,
      })
      expect(screen.getByTestId('multi-jar-summary')).toHaveTextContent('"coins":2')
      expect(screen.getByTestId('multi-jar-excluded')).toHaveTextContent('send.multi_jar.summary_excluded {"count":1}')
    })

    it('max/sweep spends the total of exactly the picked coins, without change and without freezing', async () => {
      renderXbt19()
      await fromJar2WithJar1()
      fireEvent.click(screen.getByTestId('multi-jar-select-coins'))
      await flushActUpdates()
      fireEvent.click(dialogCheckbox('e'))
      fireEvent.click(screen.getByTestId('multi-jar-utxo-dialog-apply'))
      await flushActUpdates()
      fireEvent.click(document.querySelector('#btn-sweep-trigger')!)
      await waitFor(() =>
        expect(readMulti().amount).toMatchObject({
          isSweep: true,
          sweepUtxos: [coin('c').utxo, coin('h').utxo],
          sweepAmount: 240_000,
        }),
      )
      expect(screen.getByTestId('multi-jar-change-none')).toHaveTextContent('send.multi_jar.change_none_sweep')
      expect(screen.getByTestId('sweep-multi-jar-badges')).toHaveTextContent('Jar 1')
      expect(screen.getByTestId('sweep-multi-jar-badges')).toHaveTextContent('Jar 2')
      expect(readMulti().amount?.sweepUtxos).not.toContain(coin('k').utxo) // the frozen coin stays out
    })

    it('a pick from one jar only is a single-jar send: change back to that jar, no Apricot address', async () => {
      renderXbt19()
      await fromJar2WithJar1()
      fireEvent.click(screen.getByTestId('multi-jar-select-coins'))
      await flushActUpdates()
      fireEvent.click(dialogCheckbox('c')) // nothing left from Jar 1
      fireEvent.click(screen.getByTestId('multi-jar-utxo-dialog-apply'))
      await flushActUpdates()
      expect(readMulti()).toMatchObject({ multiJarUtxos: [coin('e').utxo, coin('h').utxo], multiJarChangeJar: 2 })
      expect(readMulti().multiJarChangeAddress).toBeUndefined()
      expect(screen.queryByTestId('multi-jar-change')).not.toBeInTheDocument()
      expect(screen.getByTestId('multi-jar-summary')).toHaveTextContent('send.multi_jar.summary {')
      expect(screen.getByTestId('multi-jar-summary')).toHaveTextContent('"jar":"Jar 2"')
    })

    it('cannot send while the Apricot change address is missing', async () => {
      h.changeAddress = undefined
      h.changeAddressError = true
      renderXbt19()
      await fromJar2WithJar1()
      expect(screen.getByTestId('multi-jar-change')).toHaveTextContent('send.multi_jar.change_address_error')
      expect(submitButton()).toBeDisabled()
    })

    it('a multi-jar CoinJoin also takes the Apricot change address', async () => {
      h.maxCoinjoin = { mixdepth: 1, max_sendable: 500_000, max_selectable: 540_000, limited_by: 'balance' }
      renderXbt19()
      fireEvent.click(screen.getByText('Jar 2'))
      await flushActUpdates()
      fireEvent.click(screen.getByLabelText('send.multi_jar.label'))
      await flushActUpdates()
      fireEvent.click(screen.getByTestId('multi-jar-jar-1'))
      await flushActUpdates()
      expect(readMulti()).toMatchObject({ multiJarChangeAddress: APRICOT, multiJarChangeJar: 1 })
      expect(screen.getByTestId('multi-jar-change')).toHaveTextContent('send.multi_jar.change_to_jar_coinjoin')
    })

    it('an engine without xbt_multi_jar_change_address: no address asked, change to the lowest jar as before', async () => {
      renderXbt19({ change: false })
      await fromJar2WithJar1()
      expect(h.changeAddressCalls.every((enabled) => !enabled)).toBe(true)
      expect(readMulti().multiJarChangeAddress).toBeUndefined()
      expect(screen.queryByTestId('multi-jar-change')).not.toBeInTheDocument()
      expect(screen.getByTestId('multi-jar-summary')).toHaveTextContent('"jar":"Jar 1"')
    })
  })

  it('applies a scanned bip21 result', async () => {
    renderForm()

    const inputBefore = document.querySelector('#send-destination') as HTMLInputElement
    expect(inputBefore).toHaveValue('')

    fireEvent.click(document.querySelector('#show-qr-scanner-trigger')!)
    fireEvent.click(await screen.findByTestId('qr-scan'))

    const inputAfter = document.querySelector('#send-destination') as HTMLInputElement
    expect(inputAfter).toHaveValue('bc1qscan')

    await flushActUpdates()
  })

  it('selects a destination address from the jar selector', async () => {
    renderForm()

    const inputBefore = document.querySelector('#send-destination') as HTMLInputElement
    expect(inputBefore).toHaveValue('')

    fireEvent.click(document.querySelector('#show-address-from-jar-selector-trigger')!)
    fireEvent.click(await screen.findByTestId('jar-confirm'))

    await waitFor(() => expect(screen.getByTestId('address')).toBeInTheDocument())

    const inputAfter = document.querySelector('#send-destination') as HTMLInputElement
    expect(inputAfter).toHaveValue(h.DEFAULT_NEW_DUMMY_ADDRESS_0)

    expect(
      document.querySelector('#send-destination-address-from-jar')?.closest('[data-slot="button-group"]'),
    ).toBeInTheDocument()
  })

  it('shows an error when the jar selector address lookup fails', async () => {
    h.getaddressResult = {
      data: { address: h.DEFAULT_NEW_DUMMY_ADDRESS_0 },
      error: { message: 'boom' },
    }
    renderForm()

    const inputBefore = document.querySelector('#send-destination') as HTMLInputElement
    expect(inputBefore).toHaveValue('')

    fireEvent.click(document.querySelector('#show-address-from-jar-selector-trigger')!)

    fireEvent.click(await screen.findByTestId('jar-confirm'))

    const inputAfter = document.querySelector('#send-destination') as HTMLInputElement
    expect(inputAfter).toHaveValue('')

    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('global.errors.error_loading_address_failed'))
  })

  it('applies a pasted bip21 uri and shows success toast', async () => {
    renderForm()

    const inputBefore = document.querySelector('#send-destination') as HTMLInputElement
    expect(inputBefore).toHaveValue('')

    fireEvent.paste(inputBefore, {
      clipboardData: { getData: () => `bitcoin:${h.DEFAULT_SCAN_DUMMY_ADDRESS_1}?amount=0.5` },
    })

    const inputAfter = document.querySelector('#send-destination') as HTMLInputElement
    expect(inputAfter).toHaveValue(h.DEFAULT_SCAN_DUMMY_ADDRESS_1)

    expect(h.toastSuccess).toHaveBeenCalledWith('send.qr_scan_bip21_applied')
    await flushActUpdates()
  })

  it('ignores a non-bitcoin-uri paste', () => {
    renderForm()
    const input = document.querySelector('#send-destination') as HTMLInputElement

    fireEvent.paste(input, { clipboardData: { getData: () => 'just some text' } })

    expect(h.toastSuccess).not.toHaveBeenCalled()
  })

  it('applies pasted address and does show success toast', () => {
    renderForm()
    const inputBefore = document.querySelector('#send-destination') as HTMLInputElement

    fireEvent.paste(inputBefore, { clipboardData: { getData: () => h.DEFAULT_SCAN_DUMMY_ADDRESS_1 } })

    const inputAfter = document.querySelector('#send-destination') as HTMLInputElement
    expect(inputAfter).toHaveValue(h.DEFAULT_SCAN_DUMMY_ADDRESS_1)

    expect(h.toastSuccess).not.toHaveBeenCalled()
  })

  it('renders the debug panel when debug is enabled', () => {
    renderForm({ debug: true })
    expect(screen.getByText('isValid:')).toBeInTheDocument()
  })

  it('renders disabled state', () => {
    renderForm({ disabled: true })
    const submit = document.querySelector('button[type="submit"]')
    expect(submit).toBeDisabled()
  })

  it('submits the form', async () => {
    const onSubmit = vi.fn()
    render(
      <SendForm
        onSubmit={onSubmit}
        walletFileName="test.jmdat"
        jars={mockJars}
        walletBalanceSummary={mockBalanceSummary}
        addressSummary={mockAddressSummary}
        feeConfigValues={mockFeeConfigValues}
      />,
    )

    fireEvent.submit(document.querySelector('form')!)

    await flushActUpdates()
  })

  it('shows a network badge for a non-mainnet destination address', async () => {
    renderForm()

    const inputBefore = document.querySelector('#send-destination') as HTMLInputElement
    expect(inputBefore).toHaveValue('')

    fireEvent.change(inputBefore, { target: { value: 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx' } })

    const inputAfter = document.querySelector('#send-destination') as HTMLInputElement
    expect(inputAfter).toHaveValue('tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx')

    expect(screen.getByText('testnet')).toBeInTheDocument()

    await flushActUpdates()
  })

  it('shows empty orderbook warning when collaborative send is selected and orderbook is empty', () => {
    h.hasOrders = false
    renderForm()

    expect(screen.getByText('orderbook.alert_precheck_empty_title')).toBeInTheDocument()
  })

  it('does not show empty orderbook warning when orderbook is loading or has error', () => {
    h.hasOrders = false
    h.orderbookIsLoading = true

    const { rerender } = renderForm()
    expect(screen.queryByText('orderbook.alert_precheck_empty_title')).not.toBeInTheDocument()

    h.orderbookIsLoading = false
    h.orderbookError = true
    rerender(
      <SendForm
        onSubmit={vi.fn()}
        walletFileName="test.jmdat"
        jars={mockJars}
        walletBalanceSummary={mockBalanceSummary}
        addressSummary={mockAddressSummary}
        feeConfigValues={mockFeeConfigValues}
      />,
    )
    expect(screen.queryByText('orderbook.alert_precheck_empty_title')).not.toBeInTheDocument()
  })

  it('does not show empty orderbook warning when non-collaborative send is selected', async () => {
    h.hasOrders = false
    renderForm()

    expect(screen.getByText('orderbook.alert_precheck_empty_title')).toBeInTheDocument()

    const optionsAccordion = screen.getByRole('button', { name: /send.sending_options/i })
    fireEvent.click(optionsAccordion)

    const collaborativeSwitch = document.querySelector('#switch-is-collaborative-transaction')
    expect(collaborativeSwitch).toBeInTheDocument()
    fireEvent.click(collaborativeSwitch!)

    expect(screen.queryByText('orderbook.alert_precheck_empty_title')).not.toBeInTheDocument()

    await flushActUpdates()
  })

  describe('JoinBlaket: max in one CoinJoin', () => {
    // The 15 Nov 2026 case: jar 0 holds two deposits, the largest 297,776 sats.
    const md0Max = {
      mixdepth: 0,
      counterparties: 1,
      min_confirmations: 5,
      max_selectable: 297_776,
      max_sendable: 296_000,
      limited_by: 'md0_no_merge',
      merge_restricted: true,
      eligible_count: 2,
      eligible_value: 417_776,
      largest_utxo: 297_776,
      mergeable_pool: 0,
      immature_value: 0,
      fee_rate_sat_vb: 2,
      estimated_tx_fee: 500,
      max_maker_fee_abs: 500,
      max_maker_fee_rel: 0.001,
    }

    it('asks the daemon for the selected jar and shows the max with the reason', async () => {
      h.maxCoinjoin = md0Max
      renderForm()
      await selectJar0AndType('100000')
      const lastCall = h.maxCoinjoinCalls.findLast((it) => it.parameters.inputUtxos === undefined)
      expect(lastCall?.enabled).toBe(true)
      expect(lastCall?.parameters.mixdepth).toBe(0)
      expect(screen.getByTestId('max-coinjoin-hint')).toBeInTheDocument()
      expect(screen.getByText(/send\.max_coinjoin\.label/)).toBeInTheDocument()
      expect(screen.getByText(/send\.max_coinjoin\.md0_no_merge/)).toBeInTheDocument()
      expect(screen.queryByTestId('max-coinjoin-too-much')).not.toBeInTheDocument()
      expect(submitButton()).toBeEnabled()
    })

    it('blocks an amount above what one CoinJoin can fund, with a one-line explanation', async () => {
      h.maxCoinjoin = md0Max
      renderForm()
      await selectJar0AndType('354414')
      expect(screen.getByTestId('max-coinjoin-too-much')).toHaveTextContent('send.max_coinjoin.too_much_md0')
      expect(submitButton()).toBeDisabled()
    })

    it('only warns between the safe max and the hard max', async () => {
      h.maxCoinjoin = md0Max
      renderForm()
      await selectJar0AndType('297000')
      expect(screen.getByText(/send\.max_coinjoin\.near_limit/)).toBeInTheDocument()
      expect(submitButton()).toBeEnabled()
    })

    describe('combining jar 0 coins (explicit opt-in)', () => {
      const deposits = [coin('a'), coin('b'), coin('c')]
      const jarsWithCoins = [
        {
          ...mockJars[0],
          utxos: [
            ...deposits,
            coin('d', { frozen: true }), // not selected in coin control
            coin('e', { locktime: 1_700_000_000, value: 5_000_000 }), // fidelity bond (expired)
            coin('f', { confirmations: 2 }), // too young for a CoinJoin
          ],
        },
        mockJars[1],
      ] as unknown as Jar[]
      const depositIds = deposits.map((it) => it.utxo)
      const mergedMax = {
        ...md0Max,
        max_selectable: 900_000,
        max_sendable: 898_000,
        limited_by: 'balance',
        merge_restricted: false,
        eligible_count: 3,
        eligible_value: 900_000,
        input_count: 3,
      }

      it('is offered, unticked, with the privacy warning while jar 0 is limited', async () => {
        h.maxCoinjoin = md0Max
        renderForm({ jars: jarsWithCoins, debug: true })
        await selectJar0AndType('354414')
        expect(screen.getByTestId('md0-merge-opt-in')).toBeInTheDocument()
        expect(md0MergeOptIn()).not.toBeChecked()
        expect(screen.getByText('send.max_coinjoin.md0_merge_warning')).toBeInTheDocument()
        // the explicit-input max is only asked for once ticked
        expect(md0MaxCalls().at(-1)?.parameters.inputUtxos).toEqual(depositIds)
        expect(md0MaxCalls().at(-1)?.enabled).toBe(false)
        expect(readMd0MergeUtxos()).toBeUndefined()
        expect(submitButton()).toBeDisabled()
      })

      it('when ticked, pins exactly the selected coins (no frozen, bond or young coin) and their max', async () => {
        h.maxCoinjoin = md0Max
        h.maxCoinjoinMerged = mergedMax
        renderForm({ jars: jarsWithCoins, debug: true })
        await selectJar0AndType('100000')
        fireEvent.click(md0MergeOptIn())
        await flushActUpdates()
        expect(md0MergeOptIn()).toBeChecked()
        const explicitCall = h.maxCoinjoinCalls.findLast((it) => it.enabled && it.parameters.inputUtxos !== undefined)
        expect(explicitCall?.parameters.inputUtxos).toEqual(depositIds)
        await waitFor(() => expect(readMd0MergeUtxos()).toEqual(depositIds))
        expect(screen.getByTestId('md0-merge-all-coins')).toHaveTextContent('send.max_coinjoin.md0_merge_all_coins')
        expect(screen.getByTestId('md0-merge-young')).toBeInTheDocument()

        fireEvent.change(screen.getByPlaceholderText('send.placeholder_amount_input'), { target: { value: '600000' } })
        await flushActUpdates()
        expect(screen.queryByTestId('max-coinjoin-too-much')).not.toBeInTheDocument()
        expect(submitButton()).toBeEnabled()

        fireEvent.click(md0MergeOptIn())
        await flushActUpdates()
        await waitFor(() => expect(readMd0MergeUtxos()).toBeUndefined())
        expect(submitButton()).toBeDisabled()
      })

      it('keeps the usual limit with an engine before 0.45.0-xbt2 (no input_count)', async () => {
        h.maxCoinjoin = md0Max
        h.maxCoinjoinMerged = undefined // the old engine ignores input_utxos
        renderForm({ jars: jarsWithCoins, debug: true })
        await selectJar0AndType('354414')
        fireEvent.click(md0MergeOptIn())
        await flushActUpdates()
        expect(screen.getByTestId('md0-merge-unsupported')).toBeInTheDocument()
        expect(screen.getByTestId('max-coinjoin-too-much')).toHaveTextContent('send.max_coinjoin.too_much_md0')
        expect(readMd0MergeUtxos()).toBeUndefined()
        expect(submitButton()).toBeDisabled()
      })

      it('is not offered when jar 0 is not limited by its no-merge rule', async () => {
        h.maxCoinjoin = { ...md0Max, limited_by: 'balance', merge_restricted: true }
        renderForm({ jars: jarsWithCoins })
        await selectJar0AndType('100000')
        expect(screen.queryByTestId('md0-merge-opt-in')).not.toBeInTheDocument()
      })
    })

    it('does not ask for a send without CoinJoin', async () => {
      h.maxCoinjoin = md0Max
      renderForm()
      fireEvent.click(screen.getByText('Jar 0'))
      fireEvent.click(screen.getByText('send.sending_options'))
      await flushActUpdates()
      fireEvent.click(screen.getByLabelText('send.toggle_coinjoin'))
      await flushActUpdates()
      expect(md0MaxCalls().at(-1)?.enabled).toBe(false)
      expect(screen.queryByTestId('max-coinjoin-hint')).not.toBeInTheDocument()
    })
  })
  describe('JoinBlaket: each maker must cover the whole CoinJoin', () => {
    // the form starts with 8-10 collaborators: 12 bonded makers of 1M, 1 unbonded of 900M
    const bondedOffers = Array.from({ length: 12 }, (_, i) => ({
      counterparty: `maker-${i}`,
      oid: 0,
      ordertype: 'sw0reloffer',
      minsize: 27_300,
      maxsize: 1_000_000,
      fidelity_bond_value: 1_000,
    }))
    const unbondedOffer = {
      counterparty: 'unbonded',
      oid: 0,
      ordertype: 'sw0reloffer',
      minsize: 27_300,
      maxsize: 900_000_000,
      fidelity_bond_value: 0,
    }

    it('warns before sending more than the chosen makers can cover, without blocking', async () => {
      h.orderbookData = { offers: [...bondedOffers, unbondedOffer], fidelitybonds: [] }
      renderForm()
      await selectJar0AndType('2500000')
      const warning = screen.getByTestId('maker-liquidity-warning')
      expect(warning).toHaveTextContent('send.maker_liquidity.too_big')
      expect(warning).toHaveTextContent(`"max":"${(1_000_000).toLocaleString()}"`)
      expect(screen.getByTestId('maker-liquidity-split')).toHaveTextContent(
        `"parts":"${(1_000_000).toLocaleString()} + ${(1_000_000).toLocaleString()} + ${(500_000).toLocaleString()}"`,
      )
      expect(submitButton()).toBeEnabled()
    })

    it('does not warn when the amount fits', async () => {
      h.orderbookData = { offers: bondedOffers, fidelitybonds: [] }
      renderForm()
      await selectJar0AndType('900000')
      expect(screen.queryByTestId('maker-liquidity-warning')).not.toBeInTheDocument()
    })

    it('does not warn without an orderbook (missing, loading or failed)', async () => {
      renderForm()
      await selectJar0AndType('2500000')
      expect(screen.queryByTestId('maker-liquidity-warning')).not.toBeInTheDocument()
    })

    it('does not warn when the orderbook request failed and there is no orderbook yet', async () => {
      h.orderbookError = true
      renderForm()
      await selectJar0AndType('2500000')
      expect(screen.queryByTestId('maker-liquidity-warning')).not.toBeInTheDocument()
    })

    it('keeps warning from the last orderbook when a later refresh failed', async () => {
      h.orderbookData = { offers: bondedOffers, fidelitybonds: [] }
      h.orderbookError = true
      renderForm()
      await selectJar0AndType('2500000')
      expect(screen.getByTestId('maker-liquidity-warning')).toBeInTheDocument()
    })
  })

  describe('JoinBlaket: address of the source jar and grouped amount', () => {
    const ownAddress = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
    const ownAddressSummary = {
      [ownAddress]: { address: ownAddress, jarIndex: 0, used: false },
    } as unknown as AddressSummary
    const renderWith = (onSubmit = vi.fn()) =>
      render(
        <SendForm
          onSubmit={onSubmit}
          walletFileName="test.jmdat"
          jars={mockJars}
          walletBalanceSummary={mockBalanceSummary}
          addressSummary={ownAddressSummary}
          feeConfigValues={mockFeeConfigValues}
        />,
      )

    it('warns about an address of the source jar but still sends', async () => {
      const onSubmit = vi.fn()
      renderWith(onSubmit)
      fireEvent.click(screen.getByText('Jar 0'))
      fireEvent.change(document.querySelector('#send-destination')!, { target: { value: ownAddress } })
      fireEvent.change(amountInput(), { target: { value: '1000' } })
      await flushActUpdates()

      expect(screen.getByTestId('destination-in-source-jar')).toHaveTextContent('send.feedback_address_from_source_jar')

      fireEvent.submit(document.querySelector('form')!)
      await waitFor(() => expect(onSubmit).toHaveBeenCalled())
      const [values] = onSubmit.mock.calls[0] as [{ destination: { address: string }; amount: { amount: number } }]
      expect(values.destination.address).toBe(ownAddress)
      expect(values.amount.amount).toBe(1000)
    })

    it('has no warning when another jar is the source', async () => {
      renderWith()
      fireEvent.click(screen.getByText('Jar 1'))
      fireEvent.change(document.querySelector('#send-destination')!, { target: { value: ownAddress } })
      await flushActUpdates()
      expect(screen.queryByTestId('destination-in-source-jar')).not.toBeInTheDocument()
    })

    it('shows thousands separators in the amount and submits the plain number', async () => {
      const onSubmit = vi.fn()
      renderWith(onSubmit)
      fireEvent.click(screen.getByText('Jar 0'))
      fireEvent.change(document.querySelector('#send-destination')!, { target: { value: ownAddress } })
      fireEvent.change(amountInput(), { target: { value: '4900' } })
      await flushActUpdates()
      // same locale as the amounts Jam displays (formatSats uses the default locale)
      expect(amountInput()).toHaveValue(new Intl.NumberFormat().format(4900))
      expect(amountInput()).toHaveAttribute('type', 'text')

      fireEvent.submit(document.querySelector('form')!)
      await waitFor(() => expect(onSubmit).toHaveBeenCalled())
      const [values] = onSubmit.mock.calls[0] as [{ amount: { amount: unknown } }]
      expect(values.amount.amount).toBe(4900)
    })

    it('refuses a decimal amount instead of reading it as sats', async () => {
      const onSubmit = vi.fn()
      renderWith(onSubmit)
      fireEvent.click(screen.getByText('Jar 0'))
      fireEvent.change(document.querySelector('#send-destination')!, { target: { value: ownAddress } })
      fireEvent.change(amountInput(), { target: { value: '0.5' } })
      await flushActUpdates()
      expect(amountInput()).toHaveValue('0.5')

      fireEvent.submit(document.querySelector('form')!)
      await flushActUpdates()
      expect(onSubmit).not.toHaveBeenCalled()
      expect(screen.getByText('send.feedback_invalid_amount')).toBeInTheDocument()
    })
  })
})
