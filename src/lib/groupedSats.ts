/**
 * JoinBlaket: helpers for an amount-in-sats text input that shows thousands
 * separators while typing (e.g. "1,000,000"), with the same locale as
 * `formatSats` (the browser's default locale), so the field reads like the
 * amounts Jam displays elsewhere.
 *
 * Only whole sats are accepted. Besides digits, the input may contain the
 * locale's grouping separator and spaces or apostrophes (other common grouping
 * marks, e.g. when pasting "1 000 000"). Anything else, in particular a decimal
 * separator such as the "." of "0.5" in English, makes the text invalid instead
 * of being dropped. A group mark the user types or pastes must also sit where
 * a thousands separator goes ("1.000.000"), so "0.5" in a locale that groups
 * with "." is invalid too and never silently becomes 5 sats.
 */

const DIGIT = /\d/
// spaces (incl. no-break and narrow no-break space) and apostrophes used as group marks
const NEUTRAL_GROUP_MARKS = new Set([' ', '\u00A0', '\u202F', '\u2009', "'", '\u2019'])

export const groupSeparator = (locale?: string): string => {
  const part = new Intl.NumberFormat(locale).formatToParts(1_234_567).find((it) => it.type === 'group')
  return part?.value ?? ','
}

const isGroupMark = (char: string, separator: string) => char === separator || NEUTRAL_GROUP_MARKS.has(char)

export interface ParsedGroupedSats {
  /** The digits of the text, without separators (may be empty) */
  digits: string
  /** `false` when the text contains anything but digits and group marks */
  valid: boolean
}

export const parseGroupedSats = (text: string, locale?: string): ParsedGroupedSats => {
  const separator = groupSeparator(locale)
  let digits = ''
  let valid = true
  for (const char of text) {
    if (DIGIT.test(char)) digits += char
    else if (!isGroupMark(char, separator)) valid = false
  }
  return { digits, valid }
}

/** The value the form keeps: `undefined` for an empty field, `NaN` for invalid text. */
export const groupedSatsValue = (text: string, locale?: string): number | undefined => {
  const { digits, valid } = parseGroupedSats(text, locale)
  if (!valid) return Number.NaN
  if (digits === '') return undefined
  return Number(digits)
}

/**
 * Group marks, if any, must separate thousands: 1-3 digits, then groups of
 * exactly 3 ("1,000,000", "12 345"). Text without marks only needs digits.
 */
export const isWellGrouped = (text: string, locale?: string): boolean => {
  const separator = groupSeparator(locale)
  if (!parseGroupedSats(text, locale).valid) return false
  const groups: string[] = ['']
  for (const char of text) {
    if (DIGIT.test(char)) groups[groups.length - 1] += char
    else if (isGroupMark(char, separator)) groups.push('')
  }
  if (groups.length === 1) return true
  const [first, ...rest] = groups
  return first.length > 0 && first.length <= 3 && rest.every((group) => group.length === 3)
}

/** "1000000" -> "1,000,000" (en) / "1.000.000" (de); leading zeros are dropped. */
export const formatGroupedDigits = (digits: string, locale?: string): string => {
  if (digits === '') return ''
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0, useGrouping: true }).format(BigInt(digits))
}

export const formatGroupedSats = (value: number | undefined | null, locale?: string): string => {
  if (value === undefined || value === null || !Number.isFinite(value) || value < 0) return ''
  return formatGroupedDigits(Math.trunc(value).toFixed(0), locale)
}

const countDigits = (text: string) => [...text].filter((char) => DIGIT.test(char)).length

/** Index in `formatted` right after its `count`-th digit (0 -> start). */
export const caretAfterDigits = (formatted: string, count: number): number => {
  if (count <= 0) return 0
  let seen = 0
  for (const [index, char] of [...formatted].entries()) {
    if (DIGIT.test(char)) {
      seen++
      if (seen === count) return index + 1
    }
  }
  return formatted.length
}

export interface GroupedSatsEdit {
  text: string
  caret: number
  value: number | undefined
}

const hasGroupMark = (text: string, locale?: string) => {
  const separator = groupSeparator(locale)
  return [...text].some((char) => isGroupMark(char, separator))
}

/**
 * Handle one edit of the field: `previousText` was shown (and was a valid amount or
 * empty when `previousValid`), the input now holds `raw` with the caret at
 * `rawCaret`. Typing or deleting digits in a valid amount just regroups it. An
 * edit that brings in a group mark (typed or pasted), or any edit while the
 * text is invalid, must leave a well-grouped number; otherwise the text stays
 * as typed and is an invalid amount.
 */
export const editGroupedSats = (
  previousText: string,
  previousValid: boolean,
  raw: string,
  rawCaret: number,
  locale?: string,
): GroupedSatsEdit => {
  let prefix = 0
  while (prefix < previousText.length && prefix < raw.length && previousText[prefix] === raw[prefix]) prefix++
  let suffix = 0
  while (
    suffix < previousText.length - prefix &&
    suffix < raw.length - prefix &&
    previousText[previousText.length - 1 - suffix] === raw[raw.length - 1 - suffix]
  )
    suffix++
  const inserted = raw.slice(prefix, raw.length - suffix)
  const lenient = previousValid && !hasGroupMark(inserted, locale)
  if (!lenient && !isWellGrouped(raw, locale)) return { text: raw, caret: rawCaret, value: Number.NaN }
  return reformatGroupedSats(raw, rawCaret, locale)
}

/**
 * Reformat `raw` (the input's text after an edit) and move the caret so it stays
 * after the same digit it followed in `raw`. Invalid text is kept as typed.
 */
export const reformatGroupedSats = (raw: string, rawCaret: number, locale?: string): GroupedSatsEdit => {
  const { digits, valid } = parseGroupedSats(raw, locale)
  if (!valid) return { text: raw, caret: rawCaret, value: Number.NaN }
  if (digits === '') return { text: '', caret: 0, value: undefined }

  const text = formatGroupedDigits(digits, locale)
  const leadingZeros = digits.length - (digits.replace(/^0+/, '') || '0').length
  const digitsBeforeCaret = countDigits(raw.slice(0, rawCaret))
  const significantBefore = Math.min(Math.max(digitsBeforeCaret - leadingZeros, 0), countDigits(text))
  return { text, caret: caretAfterDigits(text, significantBefore), value: Number(digits) }
}

/**
 * Backspace right after a separator (or Delete right before one) would only
 * remove the separator, which the reformat puts back. Remove the digit next to
 * it instead. Returns `undefined` when the default key handling is fine.
 */
export const deleteAcrossSeparator = (
  text: string,
  caret: number,
  key: 'Backspace' | 'Delete',
  locale?: string,
): GroupedSatsEdit | undefined => {
  if (!parseGroupedSats(text, locale).valid) return undefined
  if (key === 'Backspace') {
    if (caret <= 0 || DIGIT.test(text[caret - 1])) return undefined
    let index = caret - 1
    while (index >= 0 && !DIGIT.test(text[index])) index--
    if (index < 0) return undefined
    return reformatGroupedSats(text.slice(0, index) + text.slice(index + 1), index, locale)
  }
  if (caret >= text.length || DIGIT.test(text[caret])) return undefined
  let index = caret
  while (index < text.length && !DIGIT.test(text[index])) index++
  if (index >= text.length) return undefined
  return reformatGroupedSats(text.slice(0, index) + text.slice(index + 1), caret, locale)
}
