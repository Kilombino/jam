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
import { useFeatures } from '@/hooks/useFeatures'
import { getErrorReason } from '@/lib/errorReason'

interface AllJarsStatus {
  enabled: boolean
  running_enabled: boolean | null
  applies_on_restart: boolean
  offer_max_one_jar: number | null
  offer_max_all_jars: number | null
  max_inputs: number | null
}

const QUERY_KEY = ['xbt-maker-all-jars']

// JoinBlaket: let the maker use the coins of all jars together (maker.merge_all_mixdepths):
// bigger offers, but the maker's own coins of different jars get linked. Off by default;
// kept by jmwalletd and read when Earn starts. Shown only with an engine that has it
// (`xbt_maker_all_jars`). Takers are not affected.
export const EarnAllJarsSwitch = ({ className, makerRunning }: { className?: string; makerRunning: boolean }) => {
  const { t } = useTranslation()
  const client = useApiClient()
  const queryClient = useQueryClient()
  const id = useId()

  const query = useQuery({
    queryKey: [...QUERY_KEY, makerRunning],
    queryFn: async () => {
      const { data } = await client.get<{ 200: AllJarsStatus }, unknown, true>({
        url: '/api/v1/xbt/maker-all-jars',
        throwOnError: true,
      })
      return data
    },
    staleTime: 0,
    retry: false,
  })

  const mutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { data } = await client.post<{ 200: AllJarsStatus }, unknown, true>({
        url: '/api/v1/xbt/maker-all-jars',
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
  const oneJar = status?.offer_max_one_jar
  const allJars = status?.offer_max_all_jars
  return (
    <Card className={className} data-testid="earn-all-jars">
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor={id} className="leading-snug">
            {t('earn.all_jars_label')}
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
          <AlertDescription>{t('earn.all_jars_warning')}</AlertDescription>
        </Alert>
        {typeof oneJar === 'number' && typeof allJars === 'number' && allJars > 0 && (
          <p className="text-muted-foreground flex items-start gap-2 text-sm" data-testid="all-jars-offer-hint">
            <InfoIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              <Trans
                i18nKey={checked === true ? 'earn.all_jars_offer_hint_on' : 'earn.all_jars_offer_hint_off'}
                components={{
                  one: <Balance valueString={String(oneJar)} />,
                  all: <Balance valueString={String(allJars)} />,
                }}
              />
            </span>
          </p>
        )}
        {status?.applies_on_restart && (
          <p className="text-brand-warning text-sm" data-testid="all-jars-applies-on-restart">
            {t('earn.all_jars_applies_on_restart')}
          </p>
        )}
        {query.isError && <p className="text-destructive text-sm">{t('earn.auto_resume_error')}</p>}
      </CardContent>
    </Card>
  )
}

/** The switch, only with an engine that has it (an older one has no such endpoint). */
export const EarnAllJarsSwitchIfSupported = (props: { className?: string; makerRunning: boolean }) => {
  const { isFeatureSupported } = useFeatures()
  return isFeatureSupported('xbt_maker_all_jars') === true ? <EarnAllJarsSwitch {...props} /> : null
}
