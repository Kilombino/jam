import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StopEarnConfirmDialog } from './StopEarnConfirmDialog'

type ChildrenProps = { children: ReactNode }
type DialogProps = ChildrenProps & { open?: boolean; onOpenChange?: (open: boolean) => void }
type MutationOptions = { mutationFn: () => Promise<unknown>; onSettled?: () => void }

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock('@tanstack/react-query', () => ({
  useMutation: ({ mutationFn, onSettled }: MutationOptions) => ({
    mutate: () => void mutationFn().finally(() => onSettled?.()),
    isPending: false,
  }),
}))

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open }: DialogProps) => (open ? <div data-testid="dialog">{children}</div> : null),
  DialogContent: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogHeader: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogTitle: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogDescription: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogFooter: ({ children }: ChildrenProps) => <div>{children}</div>,
}))

describe('StopEarnConfirmDialog', () => {
  it('explains what stopping does', () => {
    render(<StopEarnConfirmDialog open={true} onOpenChange={vi.fn()} onConfirm={vi.fn()} />)

    expect(screen.getByText('earn.modal_stop_title')).toBeInTheDocument()
    expect(screen.getByText('earn.modal_stop_text')).toBeInTheDocument()
  })

  it('does not stop on cancel', () => {
    const onOpenChange = vi.fn()
    const onConfirm = vi.fn()
    render(<StopEarnConfirmDialog open={true} onOpenChange={onOpenChange} onConfirm={onConfirm} />)

    fireEvent.click(screen.getByText('global.cancel'))

    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('stops on confirm and closes', async () => {
    const onOpenChange = vi.fn()
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(<StopEarnConfirmDialog open={true} onOpenChange={onOpenChange} onConfirm={onConfirm} />)

    fireEvent.click(screen.getByText('earn.modal_stop_confirm'))

    expect(onConfirm).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('renders nothing when closed', () => {
    render(<StopEarnConfirmDialog open={false} onOpenChange={vi.fn()} onConfirm={vi.fn()} />)
    expect(screen.queryByTestId('dialog')).not.toBeInTheDocument()
  })
})
