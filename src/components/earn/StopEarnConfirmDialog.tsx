import { type ComponentProps } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { WithRequiredProperty } from '@/types/global'
import { Spinner } from '../ui/spinner'

type StopEarnConfirmDialogProps = WithRequiredProperty<
  Omit<ComponentProps<typeof Dialog>, 'children'>,
  'open' | 'onOpenChange'
> & {
  onConfirm: () => Promise<void>
}

// JoinBlaket: Stop sits where a thumb lands on a phone, so ask before withdrawing the offer.
export const StopEarnConfirmDialog = ({
  open,
  onOpenChange,
  onConfirm,
  ...dialogProps
}: StopEarnConfirmDialogProps) => {
  const { t } = useTranslation()

  const confirmMutation = useMutation({
    mutationFn: onConfirm,
    retry: false,
    onSettled: () => onOpenChange(false),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange} {...dialogProps}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('earn.modal_stop_title')}</DialogTitle>
          <DialogDescription>{t('earn.modal_stop_text')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={confirmMutation.isPending}>
            {t('global.cancel')}
          </Button>
          <Button variant="destructive" onClick={() => confirmMutation.mutate()} disabled={confirmMutation.isPending}>
            {confirmMutation.isPending ? (
              <>
                <Spinner className="motion-reduce:hidden" />
                {t('earn.text_stopping')}
              </>
            ) : (
              t('earn.modal_stop_confirm')
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
