import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMaxCoinjoin } from './useTakerOutcome'

const mocks = vi.hoisted(() => ({
  options: undefined as { queryKey: unknown[]; queryFn: () => Promise<unknown> } | undefined,
  get: vi.fn((_request: { query: Record<string, unknown> }) => Promise.resolve({ data: { max_selectable: 1 } })),
}))

vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn((options: { queryKey: unknown[]; queryFn: () => Promise<unknown> }) => {
    mocks.options = options
    return { data: undefined }
  }),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({ get: mocks.get }),
}))

const queryOf = async (inputUtxos?: string[]) => {
  renderHook(() => useMaxCoinjoin('w.jmdat', { mixdepth: 0, counterparties: 2, inputUtxos }, true))
  await mocks.options!.queryFn()
  return { query: mocks.get.mock.calls.at(-1)![0].query, queryKey: mocks.options!.queryKey }
}

describe('useMaxCoinjoin (JoinBlaket)', () => {
  beforeEach(() => {
    mocks.get.mockClear()
  })

  it('asks for automatic selection without an input set', async () => {
    for (const inputs of [undefined, []]) {
      const { query, queryKey } = await queryOf(inputs)
      expect(query).toEqual({ mixdepth: 0, counterparties: 2 })
      expect(queryKey.at(-1)).toBeUndefined()
    }
  })

  it('asks for exactly the given inputs', async () => {
    const { query, queryKey } = await queryOf(['a:0', 'b:1'])
    expect(query).toEqual({ mixdepth: 0, counterparties: 2, input_utxos: ['a:0', 'b:1'] })
    expect(queryKey.at(-1)).toBe('a:0,b:1')
  })
})
