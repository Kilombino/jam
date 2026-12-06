import type { ReactElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EarnMd0MergeSwitch } from './EarnMd0MergeSwitch'

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toastError: vi.fn() }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey, components }: { i18nKey: string; components: Record<string, ReactElement> }) => (
    <span>
      {i18nKey}
      {components.used}
      {components.total}
    </span>
  ),
}))
vi.mock('sonner', () => ({ toast: { error: h.toastError } }))
vi.mock('@/hooks/useApiClient', () => ({ useApiClient: () => ({ get: h.get, post: h.post }) }))
vi.mock('@/components/ui/jam/Balance', () => ({
  Balance: ({ valueString }: { valueString: string }) => <b>[{valueString}]</b>,
}))

const status = (over: Record<string, unknown> = {}) => ({
  enabled: false,
  running_enabled: null,
  applies_on_restart: false,
  md0_offer_balance: 58_700_000,
  md0_total_balance: 280_000_000,
  offer_max_now: 58_700_000,
  offer_max_if_enabled: 280_000_000,
  limited: true,
  ...over,
})

const renderSwitch = (makerRunning = false) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <EarnMd0MergeSwitch makerRunning={makerRunning} />
    </QueryClientProvider>,
  )

describe('EarnMd0MergeSwitch', () => {
  beforeEach(() => {
    h.get.mockReset()
    h.post.mockReset()
    h.toastError.mockReset()
  })

  it('is off by default, warns about privacy and shows how much the rule keeps out', async () => {
    h.get.mockResolvedValue({ data: status() })
    renderSwitch()
    const sw = screen.getByRole('switch', { name: 'earn.md0_merge_label' })
    await waitFor(() => expect(sw).toBeEnabled())
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('earn.md0_merge_warning')).toBeInTheDocument()
    const hint = screen.getByTestId('md0-limit-hint')
    expect(hint).toHaveTextContent('earn.md0_merge_limit_hint')
    expect(hint).toHaveTextContent('[58700000]')
    expect(hint).toHaveTextContent('[280000000]')
    expect(screen.queryByTestId('md0-applies-on-restart')).not.toBeInTheDocument()
    expect(h.get).toHaveBeenCalledWith(expect.objectContaining({ url: '/api/v1/xbt/maker-md0' }))
  })

  it('no hint when the rule does not limit the offer', async () => {
    h.get.mockResolvedValue({ data: status({ limited: false }) })
    renderSwitch()
    await waitFor(() => expect(screen.getByRole('switch', { name: 'earn.md0_merge_label' })).toBeEnabled())
    expect(screen.queryByTestId('md0-limit-hint')).not.toBeInTheDocument()
  })

  it('turns it on through the daemon and says it applies when Earn starts again', async () => {
    const user = userEvent.setup()
    h.get.mockResolvedValue({ data: status({ running_enabled: false }) })
    h.post.mockResolvedValue({
      data: status({ enabled: true, running_enabled: false, applies_on_restart: true, limited: false }),
    })
    renderSwitch(true)
    const sw = screen.getByRole('switch', { name: 'earn.md0_merge_label' })
    await waitFor(() => expect(sw).toBeEnabled())
    await user.click(sw)
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
    expect(h.post).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/api/v1/xbt/maker-md0', body: { enabled: true } }),
    )
    expect(screen.getByTestId('md0-applies-on-restart')).toHaveTextContent('earn.md0_merge_applies_on_restart')
    expect(screen.queryByTestId('md0-limit-hint')).not.toBeInTheDocument()
  })

  it('keeps the old state and tells when saving fails', async () => {
    const user = userEvent.setup()
    h.get.mockResolvedValue({ data: status() })
    h.post.mockRejectedValue(new Error('nope'))
    renderSwitch()
    const sw = screen.getByRole('switch', { name: 'earn.md0_merge_label' })
    await waitFor(() => expect(sw).toBeEnabled())
    await user.click(sw)
    await waitFor(() => expect(h.toastError).toHaveBeenCalled())
    expect(sw).toHaveAttribute('aria-checked', 'false')
  })
})
