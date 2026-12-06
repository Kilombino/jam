import { useId } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangleIcon, InfoIcon } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent } from '@/components/ui/card'
import { Balance } from '@/components/ui/jam/Balance'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useApiClient } from '@/hooks/useApiClient'
import { getErrorReason } from '@/lib/errorReason'

interface Md0MergeStatus {
  enabled: boolean
  running_enabled: boolean | null
  applies_on_restart: boolean
  md0_offer_balance: number | null
  md0_total_balance: number | null
  offer_max_now: number | null
  offer_max_if_enabled: number | null
  limited: boolean
}

const QUERY_KEY = ['xbt-maker-md0']

// JoinBlaket: let the maker combine several jar 0 (Apricot) deposits in one CoinJoin
// (maker.allow_mixdepth_zero_merge). Off by default, as upstream; kept by jmwalletd and
// read when Earn starts. The taker is not affected.
export const EarnMd0MergeSwitch = ({ className, makerRunning }: { className?: string; makerRunning: boolean }) => {
  const { t } = useTranslation()
  const client = useApiClient()
  const queryClient = useQueryClient()
  const id = useId()

  const query = useQuery({
    queryKey: [...QUERY_KEY, makerRunning],
    queryFn: async () => {
      const { data } = await client.get<{ 200: Md0MergeStatus }, unknown, true>({
        url: '/api/v1/xbt/maker-md0',
        throwOnError: true,
      })
      return data
    },
    staleTime: 0,
    retry: false,
  })

  const mutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { data } = await client.post<{ 200: Md0MergeStatus }, unknown, true>({
        url: '/api/v1/xbt/maker-md0',
        body: { enabled },
        headers: { 'Content-Type': 'application/json' },
        throwOnError: true,
      })
      return data
    },
    onSuccess: (data) => queryClient.setQueryData([...QUERY_KEY, makerRunning], data),
    onError: (error: unknown) => toast.error(getErrorReason(error, t('global.errors.reason_unknown'))),
  })

  const status = query.data
  const checked = mutation.isPending ? mutation.variables : status?.enabled
  return (
    <Card className={className}>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor={id} className="leading-snug">
            {t('earn.md0_merge_label')}
          </Label>
          <Switch
            id={id}
            checked={checked === true}
            disabled={status === undefined || mutation.isPending}
            onCheckedChange={(value) => mutation.mutate(value)}
          />
        </div>
        <Alert variant="warning">
          <AlertTriangleIcon />
          <AlertDescription>{t('earn.md0_merge_warning')}</AlertDescription>
        </Alert>
        {status?.limited && status.offer_max_now !== null && status.md0_total_balance !== null && (
          <p className="text-muted-foreground flex items-start gap-2 text-sm" data-testid="md0-limit-hint">
            <InfoIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              <Trans
                i18nKey="earn.md0_merge_limit_hint"
                components={{
                  used: <Balance valueString={String(status.offer_max_now)} />,
                  total: <Balance valueString={String(status.md0_total_balance)} />,
                }}
              />
            </span>
          </p>
        )}
        {status?.applies_on_restart && (
          <p className="text-brand-warning text-sm" data-testid="md0-applies-on-restart">
            {t('earn.md0_merge_applies_on_restart')}
          </p>
        )}
        {query.isError && <p className="text-destructive text-sm">{t('earn.auto_resume_error')}</p>}
      </CardContent>
    </Card>
  )
}
