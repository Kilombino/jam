import { useId } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useApiClient } from '@/hooks/useApiClient'
import { getErrorReason } from '@/lib/errorReason'

interface MakerResumeSetting {
  enabled: boolean
}

const EARN_AUTO_RESUME_QUERY_KEY = ['xbt-maker-resume']

// JoinBlaket: whether jmwalletd starts Earn again after a restart (once the wallet is
// unlocked) and retries a failed maker. On by default; kept by the daemon, not the browser.
export const EarnAutoResumeSwitch = ({ className }: { className?: string }) => {
  const { t } = useTranslation()
  const client = useApiClient()
  const queryClient = useQueryClient()
  const id = useId()

  const query = useQuery({
    queryKey: EARN_AUTO_RESUME_QUERY_KEY,
    queryFn: async () => {
      const { data } = await client.get<{ 200: MakerResumeSetting }, unknown, true>({
        url: '/api/v1/xbt/maker-resume',
        throwOnError: true,
      })
      return data
    },
    staleTime: 0,
    retry: false,
  })

  const mutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { data } = await client.post<{ 200: MakerResumeSetting }, unknown, true>({
        url: '/api/v1/xbt/maker-resume',
        body: { enabled },
        headers: { 'Content-Type': 'application/json' },
        throwOnError: true,
      })
      return data
    },
    onSuccess: (data) => queryClient.setQueryData(EARN_AUTO_RESUME_QUERY_KEY, data),
    onError: (error: unknown) => toast.error(getErrorReason(error, t('global.errors.reason_unknown'))),
  })

  const checked = mutation.isPending ? mutation.variables : query.data?.enabled
  return (
    <Card className={className}>
      <CardContent className="space-y-2">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor={id} className="leading-snug">
            {t('earn.auto_resume_label')}
          </Label>
          <Switch
            id={id}
            checked={checked === true}
            disabled={query.data === undefined || mutation.isPending}
            onCheckedChange={(value) => mutation.mutate(value)}
          />
        </div>
        <p className="text-muted-foreground text-sm">{t('earn.auto_resume_description')}</p>
        {query.isError && <p className="text-destructive text-sm">{t('earn.auto_resume_error')}</p>}
      </CardContent>
    </Card>
  )
}
