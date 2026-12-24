import type { ReactElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EarnAllJarsSwitch, EarnAllJarsSwitchIfSupported } from './EarnAllJarsSwitch'

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toastError: vi.fn(), supported: true }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey, components }: { i18nKey: string; components: Record<string, ReactElement> }) => (
    <span>
      {i18nKey}
      {components.one}
      {components.all}
    </span>
  ),
}))
vi.mock('sonner', () => ({ toast: { error: h.toastError } }))
vi.mock('@/hooks/useApiClient', () => ({ useApiClient: () => ({ get: h.get, post: h.post }) }))
vi.mock('@/hooks/useFeatures', () => ({
  useFeatures: () => ({ isFeatureSupported: (name: string) => name === 'xbt_maker_all_jars' && h.supported }),
}))
vi.mock('@/components/ui/jam/Balance', () => ({
  Balance: ({ valueString }: { valueString: string }) => <b>[{valueString}]</b>,
}))

const status = (over: Record<string, unknown> = {}) => ({
  enabled: false,
  running_enabled: null,
  applies_on_restart: false,
  offer_max_one_jar: 5_000_000,
  offer_max_all_jars: 15_000_000,
  max_inputs: 10,
  ...over,
})

const wrap = (node: ReactElement) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {node}
  </QueryClientProvider>
)

describe('EarnAllJarsSwitch', () => {
  beforeEach(() => {
    h.get.mockReset()
    h.post.mockReset()
    h.toastError.mockReset()
    h.supported = true
  })

  it('is off by default, warns about privacy and shows the offer with one jar and with all', async () => {
    h.get.mockResolvedValue({ data: status() })
    render(wrap(<EarnAllJarsSwitch makerRunning={false} />))
    const sw = screen.getByRole('switch', { name: 'earn.all_jars_label' })
    await waitFor(() => expect(sw).toBeEnabled())
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('earn.all_jars_warning')).toBeInTheDocument()
    const hint = screen.getByTestId('all-jars-offer-hint')
    expect(hint).toHaveTextContent('earn.all_jars_offer_hint_off')
    expect(hint).toHaveTextContent('[5000000]')
    expect(hint).toHaveTextContent('[15000000]')
    expect(h.get).toHaveBeenCalledWith(expect.objectContaining({ url: '/api/v1/xbt/maker-all-jars' }))
  })

  it('turns it on through the daemon and says it applies when Earn starts again', async () => {
    const user = userEvent.setup()
    h.get.mockResolvedValue({ data: status({ running_enabled: false }) })
    h.post.mockResolvedValue({ data: status({ enabled: true, running_enabled: false, applies_on_restart: true }) })
    render(wrap(<EarnAllJarsSwitch makerRunning />))
    const sw = screen.getByRole('switch', { name: 'earn.all_jars_label' })
    await waitFor(() => expect(sw).toBeEnabled())
    await user.click(sw)
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
    expect(h.post).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/api/v1/xbt/maker-all-jars', body: { enabled: true } }),
    )
    expect(screen.getByTestId('all-jars-applies-on-restart')).toHaveTextContent('earn.all_jars_applies_on_restart')
    expect(screen.getByTestId('all-jars-offer-hint')).toHaveTextContent('earn.all_jars_offer_hint_on')
  })

  it('shows an error when the daemon cannot save it', async () => {
    const user = userEvent.setup()
    h.get.mockResolvedValue({ data: status() })
    h.post.mockRejectedValue(new Error('disk full'))
    render(wrap(<EarnAllJarsSwitch makerRunning={false} />))
    const sw = screen.getByRole('switch', { name: 'earn.all_jars_label' })
    await waitFor(() => expect(sw).toBeEnabled())
    await user.click(sw)
    await waitFor(() => expect(h.toastError).toHaveBeenCalled())
  })

  it('is hidden with an engine without the feature (and never asks it)', () => {
    h.supported = false
    const { container } = render(wrap(<EarnAllJarsSwitchIfSupported makerRunning={false} />))
    expect(container).toBeEmptyDOMElement()
    expect(h.get).not.toHaveBeenCalled()
  })
})
