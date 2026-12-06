import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EarnAutoResumeSwitch } from './EarnAutoResumeSwitch'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('sonner', () => ({ toast: { error: h.toastError } }))
vi.mock('@/hooks/useApiClient', () => ({ useApiClient: () => ({ get: h.get, post: h.post }) }))

const renderSwitch = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <EarnAutoResumeSwitch />
    </QueryClientProvider>,
  )

describe('EarnAutoResumeSwitch', () => {
  beforeEach(() => {
    h.get.mockReset()
    h.post.mockReset()
    h.toastError.mockReset()
  })

  it('shows the label, the explanation and the state kept by the daemon', async () => {
    h.get.mockResolvedValue({ data: { enabled: true } })
    renderSwitch()

    expect(screen.getByText('earn.auto_resume_label')).toBeInTheDocument()
    expect(screen.getByText('earn.auto_resume_description')).toBeInTheDocument()
    const sw = screen.getByRole('switch', { name: 'earn.auto_resume_label' })
    await waitFor(() => expect(sw).toBeEnabled())
    expect(sw).toHaveAttribute('aria-checked', 'true')
    expect(h.get).toHaveBeenCalledWith(expect.objectContaining({ url: '/api/v1/xbt/maker-resume' }))
  })

  it('turns it off and on through the daemon', async () => {
    const user = userEvent.setup()
    h.get.mockResolvedValue({ data: { enabled: true } })
    h.post.mockImplementation(({ body }: { body: { enabled: boolean } }) => Promise.resolve({ data: body }))
    renderSwitch()

    const sw = screen.getByRole('switch', { name: 'earn.auto_resume_label' })
    await waitFor(() => expect(sw).toBeEnabled())
    await user.click(sw)
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'))
    expect(h.post).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: '/api/v1/xbt/maker-resume', body: { enabled: false } }),
    )
    await waitFor(() => expect(sw).toBeEnabled())
    await user.click(sw)
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
    expect(h.post).toHaveBeenLastCalledWith(expect.objectContaining({ body: { enabled: true } }))
  })

  it('shows off when the daemon says off', async () => {
    h.get.mockResolvedValue({ data: { enabled: false } })
    renderSwitch()
    const sw = screen.getByRole('switch', { name: 'earn.auto_resume_label' })
    await waitFor(() => expect(sw).toBeEnabled())
    expect(sw).toHaveAttribute('aria-checked', 'false')
  })

  it('keeps the old state and tells when saving fails', async () => {
    const user = userEvent.setup()
    h.get.mockResolvedValue({ data: { enabled: true } })
    h.post.mockRejectedValue(new Error('nope'))
    renderSwitch()
    const sw = screen.getByRole('switch', { name: 'earn.auto_resume_label' })
    await waitFor(() => expect(sw).toBeEnabled())
    await user.click(sw)
    await waitFor(() => expect(h.toastError).toHaveBeenCalled())
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
  })

  it('stays disabled with a note when the setting cannot be read', async () => {
    h.get.mockRejectedValue(new Error('down'))
    renderSwitch()
    expect(await screen.findByText('earn.auto_resume_error')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'earn.auto_resume_label' })).toBeDisabled()
  })
})
