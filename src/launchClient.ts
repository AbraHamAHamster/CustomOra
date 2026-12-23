import type { Availability } from './launchApi'
// Lovable hosts the API in the same web app. Static studio builds stay offline.
const direct = import.meta.env?.VITE_CUSTOMORA_API === 'edge'
const base = import.meta.env?.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
export const configured = direct
  ? Boolean(base && key)
  : Boolean(base || import.meta.env?.VITE_CUSTOMORA_API === 'same-origin')
const url = direct ? base + '/functions/v1/customora' : '/api/public/customora'
export class LaunchRefusal extends Error {}
export async function callLaunch<T>(
  action: string,
  params: object = {},
  signal?: AbortSignal,
): Promise<T> {
  if (!configured) throw Error('The launch service is unavailable.')
  const read = action === 'status' || action === 'list' || action === 'market'
  const query = action === 'market' ? '&mint=' + encodeURIComponent((params as { mint: string }).mint) : ''
  const response = await fetch(url + (read ? '?action=' + action + query : ''), {
    method: read ? 'GET' : 'POST',
    headers: {
      ...(direct ? { apikey: key! } : {}),
      ...(read ? {} : { 'content-type': 'application/json' }),
    },
    body: read ? undefined : JSON.stringify({ action, ...params }),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(55000)]) : AbortSignal.timeout(55000),
  })
  const result = await response.json().catch(() => {
    throw Error(
      'Launch server unavailable (HTTP ' + response.status + '). Check the launch status before retrying.',
    )
  })
  if (
    (response.status === 400 ||
      (action === 'begin' && response.status === 503 && result.unstarted === true)) &&
    result.error
  )
    throw new LaunchRefusal(result.error)
  if (!response.ok) throw Error(result.error || 'The launch service is unavailable.')
  return result
}

export async function availability(): Promise<Availability> {
  if (!configured) return { enabled: false }
  try {
    return await callLaunch<Availability>('status', {}, AbortSignal.timeout(8000))
  } catch {
    return { enabled: false, reason: 'Launch service unavailable. You can still simulate and export.' }
  }
}
