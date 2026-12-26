import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Jar } from '@/context/JamWalletInfoContext'
import type { Utxo } from '@/hooks/useQueryUtxos'
import type { JamFeeConfigValues } from '@/lib/feeConfig'
import { TX_FEE_UNITS } from '@/lib/feeConfig'
import PaymentConfirmDialog from './PaymentConfirmDialog'
import type { SendFormValues } from './types'

vi.mock('react-i18next', () => ({
  Trans: ({ children, i18nKey }: { children?: ReactNode; i18nKey: string }) => (
    <span>
      {i18nKey}
      {children}
    </span>
  ),
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => (options ? `${key}:${JSON.stringify(options)}` : key),
  }),
}))

vi.mock('../dev/DevBadge', () => ({
  DevBadge: () => <span>dev-badge</span>,
}))

vi.mock('../ui/jam/Address', () => ({
  Address: ({ value }: { value: string }) => <span>address:{value}</span>,
}))

vi.mock('@/components/ui/jam/Balance', () => ({
  Balance: ({ valueString }: { valueString: string }) => <span>balance:{valueString}</span>,
}))

vi.mock('../ui/spinner', () => ({
  Spinner: () => <span>spinner</span>,
}))

const feeConfigValues: JamFeeConfigValues = {
  maxCjAbsoluteFee: 500,
  maxCjRelativeFee: 0.01,
  txFeeFactor: 0.25,
  txFee: {
    txFeeInBlocks: 6,
    txFeeUnit: TX_FEE_UNITS.BLOCKS,
  },
}

const sourceJar: Jar = {
  balanceSummary: {
    calculatedAvailableBalanceInSats: 50_000,
    calculatedTotalBalanceInSats: 50_000,
    calculatedConfirmedAvailableBalanceInSats: 50_000,
    calculatedAvailableFrozenBalanceInSats: 0,
    calculatedFrozenOrLockedBalanceInSats: 0,
  },
  color: '#e2b86a',
  jarIndex: 0,
  name: 'Source jar',
  utxos: [],
}

const destinationJar: Jar = {
  ...sourceJar,
  jarIndex: 1,
  name: 'Destination jar',
}

const makeUtxo = (overrides: Partial<Utxo>): Utxo =>
  ({
    utxo: 'tx:0',
    address: 'bcrt1qsource',
    value: 10_000,
    frozen: false,
    locktime: undefined,
    ...overrides,
  }) as Utxo

const baseValues: SendFormValues = {
  amount: {
    amount: 12_000,
    isSweep: false,
    sweepAmount: undefined,
    sweepUtxos: undefined,
  },
  destination: {
    address: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq',
    fromJar: undefined,
  },
  isCoinJoin: false,
  source: {
    fromJar: 0,
  },
  txFee: {
    txFeeInBlocks: 6,
    txFeeInSatsPerVbyte: undefined,
    txFeeUnit: TX_FEE_UNITS.BLOCKS,
  },
}

describe('PaymentConfirmDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('confirms and closes a direct send', async () => {
    const onConfirm = vi.fn<(values: SendFormValues) => Promise<void>>().mockResolvedValue(undefined)
    const onOpenChange = vi.fn()

    render(
      <PaymentConfirmDialog
        open
        onOpenChange={onOpenChange}
        onConfirm={onConfirm}
        values={baseValues}
        meta={{ feeConfigValues, sourceJar }}
      />,
    )

    expect(screen.getByText('send.confirm_send_modal.text_collaborative_tx_disabled')).toBeInTheDocument()
    expect(screen.getByText('Source jar')).toBeInTheDocument()
    expect(screen.getByText(`address:${baseValues.destination.address}`)).toBeInTheDocument()
    expect(screen.getByText('balance:12000')).toBeInTheDocument()
    expect(
      screen.getByText('send.confirm_send_modal.text_miner_fee_in_targeted_blocks:{"count":6}'),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'modal.confirm_button_reject' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)

    fireEvent.click(screen.getByRole('button', { name: 'modal.confirm_button_accept' }))
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(baseValues))
  })

  it('shows CoinJoin sweep fee details and debug payloads', () => {
    const values: SendFormValues = {
      ...baseValues,
      amount: {
        amount: undefined,
        isSweep: true,
        sweepAmount: 20_000,
        sweepUtxos: ['aaaa'.repeat(16) + ':0'],
      },
      destination: {
        address: baseValues.destination.address,
        fromJar: 1,
      },
      isCoinJoin: true,
      numCollaborators: 3,
    }

    render(
      <PaymentConfirmDialog
        debug
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={values}
        meta={{ destinationJar, feeConfigValues, sourceJar }}
      />,
    )

    expect(screen.getByText('send.confirm_send_modal.text_collaborative_tx_enabled')).toBeInTheDocument()
    expect(screen.getByText('Destination jar')).toBeInTheDocument()
    expect(screen.getByText(/send\.confirm_send_modal\.text_sweep_balance/u)).toBeInTheDocument()
    expect(screen.getAllByText('balance:20000')[0]).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('balance:1500')).toBeInTheDocument()
    expect(screen.getByText('(7.5%)')).toBeInTheDocument()
    expect(screen.getByText('dev-badge')).toBeInTheDocument()
    expect(screen.getByText(/"isCoinJoin": true/u)).toBeInTheDocument()
  })

  it('lists the utxos a sweep will spend', () => {
    const firstUtxoId = ('aaaa'.repeat(16) + ':0') as Utxo['utxo']
    const secondUtxoId = ('bbbb'.repeat(16) + ':1') as Utxo['utxo']
    const values: SendFormValues = {
      ...baseValues,
      amount: {
        amount: undefined,
        isSweep: true,
        sweepAmount: 33_000,
        sweepUtxos: [firstUtxoId, secondUtxoId],
      },
    }

    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={values}
        meta={{
          feeConfigValues,
          sourceJar: {
            ...sourceJar,
            utxos: [
              makeUtxo({ utxo: firstUtxoId, address: 'bcrt1qfirst', value: 21_000 }),
              makeUtxo({ utxo: secondUtxoId, address: 'bcrt1qsecond', value: 12_000 }),
            ],
          },
        }}
      />,
    )

    expect(screen.getByText('send.confirm_send_modal.label_coins_spent:{"count":2}')).toBeInTheDocument()
    expect(screen.getByText('aaaaaaaa…aaaaaaaa:0')).toHaveAttribute('title', firstUtxoId)
    expect(screen.getByText('send.confirm_send_modal.text_coins_spent_hint')).toBeInTheDocument()
    expect(screen.queryByTestId('confirm-coin-unspendable')).not.toBeInTheDocument()
    expect(screen.queryByTestId('confirm-coins-changed')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'modal.confirm_button_accept' })).toBeEnabled()
    expect(screen.getByText('address:bcrt1qfirst')).toBeInTheDocument()
    expect(screen.getByText('balance:21000')).toBeInTheDocument()
    expect(screen.getByText('address:bcrt1qsecond')).toBeInTheDocument()
    expect(screen.getByText('balance:12000')).toBeInTheDocument()
  })

  it('flags a pinned coin that is no longer in the jar and blocks the confirmation', () => {
    const unknownUtxoId = ('cccc'.repeat(16) + ':2') as Utxo['utxo']
    const values: SendFormValues = {
      ...baseValues,
      amount: {
        amount: undefined,
        isSweep: true,
        sweepAmount: 5_000,
        sweepUtxos: [unknownUtxoId],
      },
    }

    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={values}
        meta={{ feeConfigValues, sourceJar, availableUtxos: [] }}
      />,
    )

    expect(screen.getByText('send.confirm_send_modal.label_coins_spent:{"count":1}')).toBeInTheDocument()
    expect(screen.getByText('cccccccc…cccccccc:2')).toHaveAttribute('title', unknownUtxoId)
    expect(screen.getByTestId('confirm-coin-unspendable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'modal.confirm_button_accept' })).toBeDisabled()
  })

  it('does not list utxos for a non-sweep payment', () => {
    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={baseValues}
        meta={{ feeConfigValues, sourceJar }}
      />,
    )

    expect(screen.queryByText(/send\.confirm_send_modal\.label_coins_spent/u)).not.toBeInTheDocument()
  })

  it('JoinBlaket: shows a pinned coin frozen since "Sweep" as frozen and blocks the confirmation', () => {
    const spendableId = ('aaaa'.repeat(16) + ':0') as Utxo['utxo']
    const frozenId = ('bbbb'.repeat(16) + ':1') as Utxo['utxo']
    const values: SendFormValues = {
      ...baseValues,
      amount: { amount: undefined, isSweep: true, sweepAmount: 33_000, sweepUtxos: [spendableId, frozenId] },
    }

    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={values}
        meta={{
          feeConfigValues,
          sourceJar: {
            ...sourceJar,
            utxos: [
              makeUtxo({ utxo: spendableId, address: 'bcrt1qfirst', value: 21_000 }),
              makeUtxo({ utxo: frozenId, address: 'bcrt1qfrozen', value: 12_000, frozen: true }),
            ],
          },
        }}
      />,
    )

    // the frozen coin is shown with its address and value, not as a bare txid:vout
    expect(screen.getByText('address:bcrt1qfrozen')).toBeInTheDocument()
    expect(screen.getAllByTestId('confirm-coin-unspendable')).toHaveLength(1)
    expect(screen.getByTestId('confirm-coins-changed')).toHaveTextContent(
      'send.confirm_send_modal.text_coins_changed:{"count":1}',
    )
    expect(screen.getByRole('button', { name: 'modal.confirm_button_accept' })).toBeDisabled()
  })

  it('JoinBlaket: a multi-jar direct send warns and lists each coin with its jar', () => {
    const ids = ['aaaa', 'cccc'].map((it) => (it.repeat(16) + ':0') as Utxo['utxo'])
    const jar2: Jar = {
      ...destinationJar,
      jarIndex: 2,
      name: 'Jar two',
      utxos: [makeUtxo({ utxo: ids[1], address: 'bcrt1qtwo', value: 200_000, confirmations: 6 })],
    }
    const jar0: Jar = {
      ...sourceJar,
      utxos: [makeUtxo({ utxo: ids[0], address: 'bcrt1qzero', value: 100_000, confirmations: 6 })],
    }
    const values: SendFormValues = {
      ...baseValues,
      allowMultiJar: true,
      multiJarIndexes: [2],
      multiJarUtxos: ids,
      multiJarChangeJar: 0,
    }

    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={values}
        meta={{ feeConfigValues, sourceJar: jar0, jars: [jar0, destinationJar, jar2] }}
      />,
    )

    expect(screen.getByTestId('confirm-multi-jar')).toHaveTextContent(
      'send.confirm_send_modal.text_multi_jar:{"jars":"Source jar, Jar two"}',
    )
    expect(screen.getByText('send.confirm_send_modal.label_coins_spent:{"count":2}')).toBeInTheDocument()
    expect(screen.getAllByTestId('confirm-coin-jar').map((it) => it.textContent)).toEqual(['Source jar', 'Jar two'])
    expect(screen.queryByTestId('confirm-coin-unspendable')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'modal.confirm_button_accept' })).toBeEnabled()
  })

  it('JoinBlaket: a CoinJoin with coins of several jars says the inputs get linked, not the output', () => {
    const ids = ['aaaa', 'cccc'].map((it) => (it.repeat(16) + ':0') as Utxo['utxo'])
    const jar2: Jar = {
      ...destinationJar,
      jarIndex: 2,
      name: 'Jar two',
      utxos: [makeUtxo({ utxo: ids[1], address: 'bcrt1qtwo', value: 200_000, confirmations: 6 })],
    }
    const jar0: Jar = {
      ...sourceJar,
      utxos: [makeUtxo({ utxo: ids[0], address: 'bcrt1qzero', value: 100_000, confirmations: 6 })],
    }
    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={{
          ...baseValues,
          isCoinJoin: true,
          numCollaborators: 2,
          allowMultiJar: true,
          multiJarIndexes: [2],
          multiJarUtxos: ids,
          multiJarChangeJar: 0,
        }}
        meta={{ feeConfigValues, sourceJar: jar0, jars: [jar0, destinationJar, jar2] }}
      />,
    )
    expect(screen.getByTestId('confirm-multi-jar')).toHaveTextContent(
      'send.confirm_send_modal.text_multi_jar_coinjoin:{"jars":"Source jar, Jar two"}',
    )
    expect(screen.getAllByTestId('confirm-coin-jar').map((it) => it.textContent)).toEqual(['Source jar', 'Jar two'])
    expect(screen.getByRole('button', { name: 'modal.confirm_button_accept' })).toBeEnabled()
  })

  it('says a CoinJoin combines jar 0 coins and lists all of them', () => {
    const ids = ['aaaa', 'bbbb', 'cccc'].map((it) => (it.repeat(16) + ':0') as Utxo['utxo'])
    const values: SendFormValues = {
      ...baseValues,
      isCoinJoin: true,
      numCollaborators: 1,
      allowMd0Merge: true,
      md0MergeUtxos: ids,
    }

    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={values}
        meta={{
          feeConfigValues,
          sourceJar: {
            ...sourceJar,
            utxos: ids.map((utxo, i) => makeUtxo({ utxo, address: `bcrt1q${i}`, value: 300_000 })),
          },
        }}
      />,
    )

    expect(screen.getByTestId('confirm-md0-merge')).toHaveTextContent('send.confirm_send_modal.text_md0_merge')
    expect(screen.getByText('send.confirm_send_modal.label_coins_spent:{"count":3}')).toBeInTheDocument()
    expect(screen.getAllByText('balance:300000')).toHaveLength(3)
  })

  it('has no jar 0 line without the opt-in', () => {
    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={{ ...baseValues, isCoinJoin: true, numCollaborators: 1, md0MergeUtxos: ['x:0'] }}
        meta={{ feeConfigValues, sourceJar }}
      />,
    )

    expect(screen.queryByTestId('confirm-md0-merge')).not.toBeInTheDocument()
  })

  it('says when the recipient is an address of the source jar', () => {
    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={baseValues}
        meta={{ feeConfigValues, sourceJar, destinationInSourceJar: true }}
      />,
    )

    expect(screen.getByTestId('confirm-destination-in-source-jar')).toHaveTextContent(
      'send.confirm_send_modal.text_destination_in_source_jar',
    )
  })

  it('has no source jar line for another recipient', () => {
    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={baseValues}
        meta={{ feeConfigValues, sourceJar, destinationJar, destinationInSourceJar: false }}
      />,
    )

    expect(screen.queryByTestId('confirm-destination-in-source-jar')).not.toBeInTheDocument()
  })
})

describe('JoinBlaket xbt19: change of coins of several jars to Apricot', () => {
  const ids = ['cccc', 'dddd'].map((it) => (it.repeat(16) + ':0') as Utxo['utxo'])
  const apricot = 'bcrt1qapricotchange0000000000000000000000000'
  const apricotJar: Jar = { ...sourceJar, name: 'Apricot' }
  const jar2: Jar = {
    ...destinationJar,
    jarIndex: 2,
    name: 'Cherry',
    utxos: [makeUtxo({ utxo: ids[0], address: 'bcrt1qcherry', value: 200_000, confirmations: 6 })],
  }
  const jar3: Jar = {
    ...destinationJar,
    jarIndex: 3,
    name: 'Date',
    utxos: [makeUtxo({ utxo: ids[1], address: 'bcrt1qdate', value: 300_000, confirmations: 6 })],
  }
  const values = (extra: Partial<SendFormValues> = {}): SendFormValues => ({
    ...baseValues,
    source: { fromJar: 2 },
    allowMultiJar: true,
    multiJarIndexes: [3],
    multiJarUtxos: ids,
    multiJarChangeJar: 2,
    multiJarChangeAddress: apricot,
    ...extra,
  })
  const renderDialog = (v: SendFormValues, multiJarChange: { amount?: number; mismatch?: boolean }) =>
    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={v}
        meta={{
          feeConfigValues,
          sourceJar: jar2,
          jars: [apricotJar, destinationJar, jar2, jar3],
          multiJarChange: { jar: apricotJar, ...multiJarChange },
        }}
      />,
    )

  it('shows the full Apricot address and the change amount the engine previewed', () => {
    renderDialog(values(), { amount: 387_000 })
    expect(screen.getByTestId('confirm-change')).toHaveTextContent('Apricot')
    expect(screen.getByTestId('confirm-change-address')).toHaveTextContent(`address:${apricot}`)
    expect(screen.getByTestId('confirm-change-amount')).toHaveTextContent('balance:387000')
    expect(screen.getByTestId('confirm-change')).toHaveTextContent(
      'send.confirm_send_modal.text_change_apricot:{"jar":"Apricot"}',
    )
    expect(screen.getByRole('button', { name: 'modal.confirm_button_accept' })).toBeEnabled()
  })

  it('says there is no change for a sweep', () => {
    renderDialog(values({ amount: { isSweep: true, amount: undefined, sweepAmount: 500_000, sweepUtxos: ids } }), {})
    expect(screen.getByTestId('confirm-change-none')).toHaveTextContent(
      'send.confirm_send_modal.text_change_none_sweep',
    )
    expect(screen.queryByTestId('confirm-change-address')).not.toBeInTheDocument()
  })

  it('a CoinJoin shows the address with its own explanation', () => {
    renderDialog(values({ isCoinJoin: true, numCollaborators: 2 }), {})
    expect(screen.getByTestId('confirm-change-address')).toHaveTextContent(apricot)
    expect(screen.getByTestId('confirm-change')).toHaveTextContent('text_change_apricot_coinjoin')
  })

  it('blocks the confirmation if the engine would pay another change address', () => {
    renderDialog(values(), { amount: 387_000, mismatch: true })
    expect(screen.getByTestId('confirm-change-mismatch')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'modal.confirm_button_accept' })).toBeDisabled()
  })

  it('has no change line for a single-jar send', () => {
    render(
      <PaymentConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        values={baseValues}
        meta={{ feeConfigValues, sourceJar }}
      />,
    )
    expect(screen.queryByTestId('confirm-change')).not.toBeInTheDocument()
  })
})
