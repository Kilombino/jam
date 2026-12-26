import { useQuery } from '@tanstack/react-query'
import type { DirectSendRequestXbt } from '@/components/send/collaborativeSend'
import { useApiClient } from '@/hooks/useApiClient'
import type { WalletFileName } from '@/lib/utils'

/** GET /wallet/{name}/xbt/multi-jar-change-address (engine ≥ 0.45.0-xbt6). */
export interface MultiJarChangeAddress {
  address: string
  mixdepth: number
  index: number
}

/** POST /wallet/{name}/xbt/multi-jar-send-preview: the direct send built and signed, not broadcast. */
export interface MultiJarSendPreview {
  send_amount: number
  fee: number
  fee_rate: number
  change_amount: number
  change_address: string
  num_inputs: number
  num_outputs: number
  input_mixdepths: number[]
}

/**
 * JoinBlaket: the jar 0 (Apricot) address the change of a send with coins of
 * several jars goes to. The engine reserves it and keeps handing out the same
 * one until it is used, so showing it never skips addresses; the send passes it
 * back as `change_address` and the engine uses exactly that address.
 * `refreshKey` changes when the wallet's coins change (a used address is replaced).
 */
export const useMultiJarChangeAddress = (walletFileName: WalletFileName, refreshKey: string, enabled: boolean) => {
  const client = useApiClient()
  return useQuery({
    queryKey: [walletFileName, 'xbt-multi-jar-change-address', refreshKey],
    queryFn: async () => {
      const { data } = await client.get<{ 200: MultiJarChangeAddress }, unknown, true>({
        url: '/api/v1/wallet/{walletname}/xbt/multi-jar-change-address',
        path: { walletname: walletFileName },
        throwOnError: true,
      })
      return data
    },
    enabled,
    retry: 1,
    staleTime: 0,
  })
}

/**
 * JoinBlaket: what a multi-jar direct send with `change_address` will do (fee and
 * change at the base fee rate; the send itself may pick a slightly higher rate).
 */
export const useMultiJarSendPreview = (
  walletFileName: WalletFileName,
  request: DirectSendRequestXbt | undefined,
  enabled: boolean,
) => {
  const client = useApiClient()
  return useQuery({
    queryKey: [walletFileName, 'xbt-multi-jar-send-preview', JSON.stringify(request ?? null)],
    queryFn: async () => {
      const { data } = await client.post<{ 200: MultiJarSendPreview }, unknown, true>({
        url: '/api/v1/wallet/{walletname}/xbt/multi-jar-send-preview',
        path: { walletname: walletFileName },
        body: request,
        headers: { 'Content-Type': 'application/json' },
        throwOnError: true,
      })
      return data
    },
    enabled: enabled && request?.change_address !== undefined,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  })
}
