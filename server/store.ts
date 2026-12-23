import type { Spec } from '../src/chain/assemble'
import type { Progress, Quote } from '../src/launchApi'
export type Job = Progress & { spec: Spec; uri: string; quote?: Quote }
export type Store = (op: string, id?: string, payload?: unknown) => Promise<any>

export function cloudStore(url: string, key: string): Store {
  return async (op, id, payload) => {
    if (!url || !key) throw Error('Missing Cloud settings')
    const response = await fetch(url + '/rest/v1/rpc/customora_store', {
      method: 'POST',
      headers: {
        apikey: key,
        ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ op, job_id: id ?? null, payload: payload ?? {} }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) throw Error('Cloud storage unavailable')
    const raw = await response.text()
    return raw ? JSON.parse(raw) : null
  }
}
