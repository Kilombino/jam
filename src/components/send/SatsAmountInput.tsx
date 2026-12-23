import { useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react'
import { deleteAcrossSeparator, editGroupedSats, formatGroupedSats } from '@/lib/groupedSats'
import { Input } from '../ui/input'

type SatsAmountInputProps = Omit<ComponentProps<typeof Input>, 'value' | 'defaultValue' | 'onChange' | 'type'> & {
  /** Whole sats; `undefined`/`null` = empty, `NaN` = the text is not a valid amount */
  value: number | undefined | null
  onChange: (value: number | undefined) => void
  /** Defaults to the browser's locale, like `formatSats` */
  locale?: string
}

const sameValue = (a: number | undefined | null, b: number | undefined | null) =>
  Object.is(a ?? undefined, b ?? undefined)

/**
 * JoinBlaket: amount field (in sats) that shows thousands separators while
 * typing ("1,000,000"), keeping the caret after the same digit. The form value
 * stays a plain number (or `undefined`/`NaN`), so what is sent is unchanged.
 */
export const SatsAmountInput = ({ value, onChange, locale, onKeyDown, ref, ...props }: SatsAmountInputProps) => {
  const [state, setState] = useState(() => ({ text: formatGroupedSats(value, locale), value }))
  const inputRef = useRef<HTMLInputElement | null>(null)
  const pendingCaret = useRef<number | null>(null)

  // The value was changed from outside (reset, BIP21 amount, sweep cleared...): show it.
  if (!sameValue(value, state.value)) {
    setState({ text: Number.isNaN(value) ? state.text : formatGroupedSats(value, locale), value })
  }

  useLayoutEffect(() => {
    const caret = pendingCaret.current
    const input = inputRef.current
    if (caret === null || input === null) return
    pendingCaret.current = null
    if (document.activeElement === input) input.setSelectionRange(caret, caret)
  })

  const apply = (edit: { text: string; caret: number; value: number | undefined }) => {
    pendingCaret.current = edit.caret
    setState({ text: edit.text, value: edit.value })
    onChange(edit.value)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key !== 'Backspace' && event.key !== 'Delete') return
    const input = event.currentTarget
    if (input.selectionStart === null || input.selectionStart !== input.selectionEnd) return
    const edit = deleteAcrossSeparator(input.value, input.selectionStart, event.key, locale)
    if (edit === undefined) return
    event.preventDefault()
    apply(edit)
  }

  return (
    <Input
      {...props}
      ref={(element) => {
        inputRef.current = element
        if (typeof ref === 'function') ref(element)
        else if (ref) ref.current = element
      }}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      spellCheck={false}
      value={state.text}
      onKeyDown={handleKeyDown}
      onChange={(event) => {
        const raw = event.target.value
        const caret = event.target.selectionStart ?? raw.length
        apply(editGroupedSats(state.text, !Number.isNaN(state.value), raw, caret, locale))
      }}
    />
  )
}
