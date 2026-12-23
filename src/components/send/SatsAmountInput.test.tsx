import { useState } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SatsAmountInput } from './SatsAmountInput'

const Harness = ({
  initial,
  onValue,
  locale = 'en-US',
}: {
  initial?: number
  onValue?: (value: number | undefined) => void
  locale?: string
}) => {
  const [value, setValue] = useState<number | undefined>(initial)
  return (
    <>
      <SatsAmountInput
        aria-label="amount"
        locale={locale}
        value={value}
        onChange={(next) => {
          setValue(next)
          onValue?.(next)
        }}
      />
      <button type="button" onClick={() => setValue(undefined)}>
        clear
      </button>
      <button type="button" onClick={() => setValue(50_000_000)}>
        external
      </button>
      <span data-testid="value">{String(value)}</span>
    </>
  )
}

const input = () => screen.getByLabelText<HTMLInputElement>('amount')

describe('SatsAmountInput', () => {
  it('groups thousands while typing and keeps a numeric value', async () => {
    const onValue = vi.fn()
    render(<Harness onValue={onValue} />)
    await userEvent.type(input(), '1000000')

    expect(input()).toHaveValue('1,000,000')
    expect(input()).toHaveAttribute('inputmode', 'numeric')
    expect(screen.getByTestId('value')).toHaveTextContent('1000000')
    expect(onValue).toHaveBeenLastCalledWith(1_000_000)
    expect(input().selectionStart).toBe(9)
  })

  it('keeps the caret after the digit typed in the middle', async () => {
    render(<Harness initial={1000} />)
    expect(input()).toHaveValue('1,000')
    input().focus()
    input().setSelectionRange(3, 3) // "1,0|00"
    await userEvent.keyboard('5')

    expect(input()).toHaveValue('10,500')
    expect(input().selectionStart).toBe(4)
  })

  it('removes the digit before a separator on Backspace', async () => {
    render(<Harness initial={12_345} />)
    input().focus()
    input().setSelectionRange(3, 3) // "12,|345"
    await userEvent.keyboard('{Backspace}')

    expect(input()).toHaveValue('1,345')
    expect(screen.getByTestId('value')).toHaveTextContent('1345')
    expect(input().selectionStart).toBe(1)
  })

  it('accepts a pasted grouped amount', async () => {
    render(<Harness />)
    input().focus()
    await userEvent.paste('2,500,000')
    expect(input()).toHaveValue('2,500,000')
    expect(screen.getByTestId('value')).toHaveTextContent('2500000')

    await userEvent.clear(input())
    await userEvent.paste('1 000 000')
    expect(input()).toHaveValue('1,000,000')
    expect(screen.getByTestId('value')).toHaveTextContent('1000000')
  })

  it('keeps a decimal amount as typed and marks it invalid', async () => {
    render(<Harness />)
    input().focus()
    await userEvent.paste('0.5')
    expect(input()).toHaveValue('0.5')
    expect(screen.getByTestId('value')).toHaveTextContent('NaN')
  })

  it('shows a value set from outside and clears with it', () => {
    render(<Harness initial={21} />)
    expect(input()).toHaveValue('21')
    act(() => screen.getByText('external').click())
    expect(input()).toHaveValue('50,000,000')
    act(() => screen.getByText('clear').click())
    expect(input()).toHaveValue('')
  })

  it('does not read "0.5" as 5 sats where "." groups thousands', async () => {
    render(<Harness locale="de-DE" />)
    await userEvent.type(input(), '0.5')
    expect(input()).toHaveValue('0.5')
    expect(screen.getByTestId('value')).toHaveTextContent('NaN')

    await userEvent.clear(input())
    await userEvent.type(input(), '1234567')
    expect(input()).toHaveValue('1.234.567')
    expect(screen.getByTestId('value')).toHaveTextContent('1234567')
  })
})
