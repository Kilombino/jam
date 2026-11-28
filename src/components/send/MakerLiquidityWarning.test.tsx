import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { OrderbookOffer } from '@/lib/api/orderbook'
import { MakerLiquidityWarning } from './MakerLiquidityWarning'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => key + (options ? ' ' + JSON.stringify(options) : ''),
  }),
}))

const offer = (counterparty: string, maxsize: number, bond = 1_000): OrderbookOffer => ({
  counterparty,
  oid: 0,
  ordertype: 'sw0reloffer',
  minsize: 27_300,
  maxsize,
  fidelity_bond_value: bond,
})

// 25M, 25M, 50M: 1 maker → 50M, 2 makers → 25M, 3 makers → 25M
const offers = [offer('a', 25_000_000), offer('b', 25_000_000), offer('c', 50_000_000)]
const sats = (value: number) => value.toLocaleString()

describe('MakerLiquidityWarning', () => {
  it('warns when the amount is above what k makers can cover and suggests a split', () => {
    render(<MakerLiquidityWarning offers={offers} amount={75_000_000} makers={3} />)
    const warning = screen.getByTestId('maker-liquidity-warning')
    expect(warning).toHaveTextContent('send.maker_liquidity.too_big')
    expect(warning).toHaveTextContent(`"count":3,"max":"${sats(25_000_000)}"`)
    expect(screen.getByTestId('maker-liquidity-split')).toHaveTextContent(
      `send.maker_liquidity.split {"parts":"${sats(25_000_000)} + ${sats(25_000_000)} + ${sats(25_000_000)}"}`,
    )
  })

  it('splits by the 1-maker max with 1 maker (75M → 50M + 25M)', () => {
    render(<MakerLiquidityWarning offers={offers} amount={75_000_000} makers={1} />)
    expect(screen.getByTestId('maker-liquidity-warning')).toHaveTextContent(`"count":1,"max":"${sats(50_000_000)}"`)
    expect(screen.getByTestId('maker-liquidity-split')).toHaveTextContent(
      `"parts":"${sats(50_000_000)} + ${sats(25_000_000)}"`,
    )
  })

  it('summarises long splits instead of listing every part', () => {
    render(<MakerLiquidityWarning offers={offers} amount={200_000_000} makers={2} />)
    expect(screen.getByTestId('maker-liquidity-split')).toHaveTextContent(
      `send.maker_liquidity.split_many {"count":8,"max":"${sats(25_000_000)}"}`,
    )
  })

  it('says nothing when the amount fits', () => {
    render(<MakerLiquidityWarning offers={offers} amount={25_000_000} makers={3} />)
    expect(screen.queryByTestId('maker-liquidity-warning')).not.toBeInTheDocument()
  })

  it('does not count makers without a fidelity bond', () => {
    render(
      <MakerLiquidityWarning offers={[...offers, offer('unbonded', 900_000_000, 0)]} amount={60_000_000} makers={1} />,
    )
    expect(screen.getByTestId('maker-liquidity-warning')).toHaveTextContent(`"max":"${sats(50_000_000)}"`)
  })

  it('with fewer bonded makers than collaborators, says the CoinJoin uses at most that many', () => {
    render(<MakerLiquidityWarning offers={offers} amount={1_000} makers={4} />)
    expect(screen.getByTestId('maker-liquidity-fewer')).toHaveTextContent(
      'send.maker_liquidity.fewer_makers {"count":3}',
    )
    expect(screen.queryByTestId('maker-liquidity-split')).not.toBeInTheDocument()
  })

  it('uses the singular count with a single bonded maker', () => {
    render(<MakerLiquidityWarning offers={[offer('only', 25_000_000)]} amount={1_000} makers={3} />)
    expect(screen.getByTestId('maker-liquidity-fewer')).toHaveTextContent(
      'send.maker_liquidity.fewer_makers {"count":1}',
    )
  })

  it('warns that the CoinJoin cannot be done without bonded makers', () => {
    render(
      <MakerLiquidityWarning
        offers={[offer('a', 25_000_000, 0), offer('b', 50_000_000, 0)]}
        amount={1_000}
        makers={1}
      />,
    )
    expect(screen.getByTestId('maker-liquidity-warning')).toHaveTextContent('send.maker_liquidity.no_bonded_makers')
    expect(screen.queryByTestId('maker-liquidity-fewer')).not.toBeInTheDocument()
  })

  describe('the real 28 Nov 2026 orderbook (4 bonded makers), 10 collaborators', () => {
    const realOffers = [
      offer('J5862dfYXc', 38_836_440, 2_308_489),
      offer('J59HWFpyLj', 14_785_856, 656_535),
      offer('J52fTDn5cz', 20_068_298, 89_862),
      offer('J52NSFSiAJ', 12_767_615, 19_553),
    ]

    it('50,000 sats fits: only the "at most 4 makers" line', () => {
      render(<MakerLiquidityWarning offers={realOffers} amount={50_000} makers={10} />)
      const warning = screen.getByTestId('maker-liquidity-warning')
      expect(screen.getByTestId('maker-liquidity-fewer')).toHaveTextContent('{"count":4}')
      expect(warning).not.toHaveTextContent('send.maker_liquidity.too_big')
      expect(screen.queryByTestId('maker-liquidity-split')).not.toBeInTheDocument()
    })

    it('20,000,000 sats does not fit 4 makers: also too_big and the split for 4', () => {
      render(<MakerLiquidityWarning offers={realOffers} amount={20_000_000} makers={10} />)
      const warning = screen.getByTestId('maker-liquidity-warning')
      expect(screen.getByTestId('maker-liquidity-fewer')).toHaveTextContent('{"count":4}')
      expect(warning).toHaveTextContent(`send.maker_liquidity.too_big {"count":4,"max":"${sats(12_767_615)}"}`)
      expect(screen.getByTestId('maker-liquidity-split')).toHaveTextContent(
        `"parts":"${sats(12_767_615)} + ${sats(7_232_385)}"`,
      )
    })
  })

  it('shows nothing without an orderbook', () => {
    const { container } = render(<MakerLiquidityWarning offers={undefined} amount={75_000_000} makers={3} />)
    expect(container).toBeEmptyDOMElement()
    render(<MakerLiquidityWarning offers={[]} amount={75_000_000} makers={3} />)
    expect(screen.queryByTestId('maker-liquidity-warning')).not.toBeInTheDocument()
  })
})
