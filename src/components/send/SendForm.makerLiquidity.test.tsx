import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { AddressSummary, Jar } from '@/context/JamWalletInfoContext'
import type { OrderbookResponse } from '@/lib/api/orderbook'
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
    orderbookResponses: [] as (OrderbookResponse | Error)[],
    orderbookCalls: 0,
    maxCoinjoinCalls: [] as { parameters: Record<string, unknown>; enabled: boolean }[],
  }
})

vi.mock('@/hooks/useTakerOutcome', () => ({
  useMaxCoinjoin: (_wallet: string, parameters: Record<string, unknown>, enabled: boolean) => {
    h.maxCoinjoinCalls.push({ parameters, enabled })
    return { data: enabled ? h.maxCoinjoin : undefined }
  },
}))

vi.mock('@/lib/api/orderbook', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/orderbook')>()),
  fetchOrderbook: () => {
    const response = h.orderbookResponses[Math.min(h.orderbookCalls, h.orderbookResponses.length - 1)]
    h.orderbookCalls++
    return response instanceof Error ? Promise.reject(response) : Promise.resolve(response)
  },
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
  Address: () => <div data-testid="address" />,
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

const emptyAddressSummary: AddressSummary = {}

const typeAmount = async (amount: string) => {
  fireEvent.click(screen.getByText('Apricot'))
  fireEvent.change(screen.getByPlaceholderText('send.placeholder_amount_input'), { target: { value: amount } })
  await flushActUpdates()
}

// The 28 Nov 2026 orderbook (JoinBlaket 0.43.0-xbt10): only 4 bonded makers.
const realOrderbook = {
  offers: [
    ['J5862dfYXc', 38_836_440, 2_308_489],
    ['J59HWFpyLj', 14_785_856, 656_535],
    ['J52fTDn5cz', 20_068_298, 89_862],
    ['J52NSFSiAJ', 12_767_615, 19_553],
  ].map(([counterparty, maxsize, bond]) => ({
    counterparty: String(counterparty),
    oid: 0,
    ordertype: 'sw0reloffer' as const,
    minsize: 100_000,
    maxsize: Number(maxsize),
    txfee: 0,
    cjfee: '0.00002',
    fidelity_bond_value: Number(bond),
  })),
  fidelitybonds: [],
} satisfies OrderbookResponse

describe('SendForm: maker liquidity warning with the real orderbook query', () => {
  const jars = [
    {
      jarIndex: 0,
      name: 'Apricot',
      color: '#000',
      balanceSummary: {
        calculatedAvailableBalanceInSats: 100_000_000,
        calculatedTotalBalanceInSats: 100_000_000,
        calculatedFrozenOrLockedBalanceInSats: 0,
      },
      utxos: [],
    },
  ] as unknown as Jar[]

  const renderForm = () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } })
    render(
      <QueryClientProvider client={queryClient}>
        <SendForm
          onSubmit={vi.fn()}
          walletFileName="test.jmdat"
          jars={jars}
          walletBalanceSummary={{ calculatedTotalBalanceInSats: 100_000_000 } as unknown as BalanceSummary}
          addressSummary={emptyAddressSummary}
          feeConfigValues={
            {
              txFeeFactor: 0.1,
              maxCjAbsoluteFee: 100,
              txFee: { txFeeUnit: 'blocks', txFeeInBlocks: 3, txFeeInSatsPerVbyte: undefined },
            } as unknown as JamFeeConfigValues
          }
        />
      </QueryClientProvider>,
    )
  }

  beforeEach(() => {
    h.orderbookCalls = 0
    h.orderbookResponses = []
  })

  it('warns with the default collaborators untouched (8-10) and only 4 bonded makers', async () => {
    h.orderbookResponses = [realOrderbook]
    renderForm()
    await typeAmount('50000')

    const warning = await screen.findByTestId('maker-liquidity-warning')
    expect(warning).toHaveTextContent('send.maker_liquidity.fewer_makers {"count":4}')
    expect(warning).not.toHaveTextContent('send.maker_liquidity.too_big')
  })

  it('with 20,000,000 sats also says what 4 makers can fill, with the default collaborators untouched', async () => {
    h.orderbookResponses = [realOrderbook]
    renderForm()
    await typeAmount('20000000')

    const warning = await screen.findByTestId('maker-liquidity-warning')
    expect(warning).toHaveTextContent('send.maker_liquidity.fewer_makers {"count":4}')
    expect(warning).toHaveTextContent(
      `send.maker_liquidity.too_big {"count":4,"max":"${(12_767_615).toLocaleString()}"}`,
    )
  })

  it('still warns when the first orderbook request failed (jmwalletd 502 while the watcher starts)', async () => {
    h.orderbookResponses = [new Error('Failed to fetch orderbook: 502'), realOrderbook]
    renderForm()
    await typeAmount('50000')

    const warning = await screen.findByTestId('maker-liquidity-warning', {}, { timeout: 3_000 })
    expect(warning).toHaveTextContent('send.maker_liquidity.fewer_makers {"count":4}')
    expect(h.orderbookCalls).toBeGreaterThanOrEqual(2)
  })
})
