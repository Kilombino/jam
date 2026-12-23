import { describe, expect, it } from 'vitest'
import {
  caretAfterDigits,
  deleteAcrossSeparator,
  editGroupedSats,
  formatGroupedSats,
  groupedSatsValue,
  groupSeparator,
  isWellGrouped,
  parseGroupedSats,
  reformatGroupedSats,
} from './groupedSats'

describe('groupedSats', () => {
  it('uses the locale grouping separator', () => {
    expect(groupSeparator('en-US')).toBe(',')
    expect(groupSeparator('de-DE')).toBe('.')
    expect(formatGroupedSats(1_000_000, 'en-US')).toBe('1,000,000')
    expect(formatGroupedSats(1_000_000, 'de-DE')).toBe('1.000.000')
    expect(formatGroupedSats(1_000_000, 'fr-FR')).toBe('1 000 000')
    expect(formatGroupedSats(undefined, 'en-US')).toBe('')
    expect(formatGroupedSats(Number.NaN, 'en-US')).toBe('')
    expect(formatGroupedSats(2_100_000_000_000_000, 'en-US')).toBe('2,100,000,000,000,000')
  })

  it('reads digits and group marks, and refuses anything else', () => {
    expect(parseGroupedSats('1,000,000', 'en-US')).toEqual({ digits: '1000000', valid: true })
    expect(parseGroupedSats('1 000 000', 'en-US')).toEqual({ digits: '1000000', valid: true })
    expect(parseGroupedSats('1.000.000', 'de-DE')).toEqual({ digits: '1000000', valid: true })
    expect(groupedSatsValue('1,000,000', 'en-US')).toBe(1_000_000)
    expect(groupedSatsValue('', 'en-US')).toBeUndefined()
    expect(groupedSatsValue(',', 'en-US')).toBeUndefined()
    // a decimal separator is never dropped: 0.5 must not become 5 sats
    expect(groupedSatsValue('0.5', 'en-US')).toBeNaN()
    expect(groupedSatsValue('0,5', 'de-DE')).toBeNaN()
    expect(groupedSatsValue('1e5', 'en-US')).toBeNaN()
    expect(groupedSatsValue('-5', 'en-US')).toBeNaN()
  })

  it('reformats while typing and keeps the caret after the same digit', () => {
    expect(reformatGroupedSats('1000', 4, 'en-US')).toEqual({ text: '1,000', caret: 5, value: 1000 })
    expect(reformatGroupedSats('1,0000', 6, 'en-US')).toEqual({ text: '10,000', caret: 6, value: 10_000 })
    // typing a digit in the middle: "1,0|00" + "5" -> "10,500" with the caret after the 5
    expect(reformatGroupedSats('1,0500', 4, 'en-US')).toEqual({ text: '10,500', caret: 4, value: 10_500 })
    // caret at the start stays there
    expect(reformatGroupedSats('91,000', 1, 'en-US')).toEqual({ text: '91,000', caret: 1, value: 91_000 })
    expect(reformatGroupedSats('0012', 4, 'en-US')).toEqual({ text: '12', caret: 2, value: 12 })
    expect(reformatGroupedSats('000', 3, 'en-US')).toEqual({ text: '0', caret: 1, value: 0 })
    expect(reformatGroupedSats('', 0, 'en-US')).toEqual({ text: '', caret: 0, value: undefined })
    const invalid = reformatGroupedSats('0.5', 3, 'en-US')
    expect(invalid.text).toBe('0.5')
    expect(invalid.caret).toBe(3)
    expect(invalid.value).toBeNaN()
    expect(reformatGroupedSats('1000000', 7, 'de-DE')).toEqual({ text: '1.000.000', caret: 9, value: 1_000_000 })
  })

  it('maps a digit count to a caret position', () => {
    expect(caretAfterDigits('1,000', 0)).toBe(0)
    expect(caretAfterDigits('1,000', 1)).toBe(1)
    expect(caretAfterDigits('1,000', 2)).toBe(3)
    expect(caretAfterDigits('1,000', 9)).toBe(5)
  })

  it('deletes the digit next to a separator', () => {
    // Backspace on "12,|345" removes the 2, Delete on "12|,345" removes the 3
    expect(deleteAcrossSeparator('12,345', 3, 'Backspace', 'en-US')).toEqual({ text: '1,345', caret: 1, value: 1345 })
    expect(deleteAcrossSeparator('12,345', 2, 'Delete', 'en-US')).toEqual({ text: '1,245', caret: 3, value: 1245 })
    expect(deleteAcrossSeparator('12,345', 4, 'Backspace', 'en-US')).toBeUndefined()
    expect(deleteAcrossSeparator('12,345', 1, 'Delete', 'en-US')).toBeUndefined()
    expect(deleteAcrossSeparator('12,345', 0, 'Backspace', 'en-US')).toBeUndefined()
    expect(deleteAcrossSeparator('0.5', 2, 'Backspace', 'en-US')).toBeUndefined()
  })

  it('only accepts group marks where thousands separators go', () => {
    expect(isWellGrouped('1,000,000', 'en-US')).toBe(true)
    expect(isWellGrouped('12 345', 'en-US')).toBe(true)
    expect(isWellGrouped('1000', 'en-US')).toBe(true)
    expect(isWellGrouped('1,00', 'en-US')).toBe(false)
    expect(isWellGrouped('0.5', 'de-DE')).toBe(false)
    expect(isWellGrouped('1234,567', 'en-US')).toBe(false)
    expect(isWellGrouped(',123', 'en-US')).toBe(false)
  })

  it('regroups digit edits but checks edits that bring in a group mark', () => {
    // typing / deleting digits in a valid amount just regroups
    expect(editGroupedSats('1,000', true, '1,0000', 6, 'en-US')).toEqual({ text: '10,000', caret: 6, value: 10_000 })
    expect(editGroupedSats('1,234', true, '1,34', 2, 'en-US')).toEqual({ text: '134', caret: 1, value: 134 })
    // pasting a grouped amount
    expect(editGroupedSats('', true, '1 000 000', 9, 'de-DE')).toEqual({
      text: '1.000.000',
      caret: 9,
      value: 1_000_000,
    })
    expect(editGroupedSats('', true, '1.000.000', 9, 'de-DE').value).toBe(1_000_000)
    // "0.5" where "." groups thousands is not 5 sats, typed or pasted
    expect(editGroupedSats('', true, '0.5', 3, 'de-DE').value).toBeNaN()
    const typedDot = editGroupedSats('0', true, '0.', 2, 'de-DE')
    expect(typedDot.text).toBe('0.')
    expect(typedDot.value).toBeNaN()
    const thenFive = editGroupedSats('0.', false, '0.5', 3, 'de-DE')
    expect(thenFive.text).toBe('0.5')
    expect(thenFive.value).toBeNaN()
    // and back to valid once the stray mark is gone
    expect(editGroupedSats('0.', false, '0', 1, 'de-DE')).toEqual({ text: '0', caret: 1, value: 0 })
    // typing the separators by hand works once the group is complete
    expect(editGroupedSats('1,00', false, '1,000', 5, 'en-US')).toEqual({ text: '1,000', caret: 5, value: 1000 })
    // a decimal separator is never accepted
    expect(editGroupedSats('', true, '0,5', 3, 'de-DE').value).toBeNaN()
  })
})
