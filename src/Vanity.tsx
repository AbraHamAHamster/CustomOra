import { useRef, useState, useEffect } from 'react'
export function Vanity() {
  const worker = useRef<Worker | null>(null)
  const [state, set] = useState<{ count?: number; address?: string; error?: string }>({})
  const busy = state.count !== undefined && !state.address
  const stop = () => {
    worker.current?.terminate()
    worker.current = null
  }
  useEffect(() => stop, [])
  function start() {
    if (busy) {
      stop()
      set({})
      return
    }
    set({ count: 0 })
    const w = (worker.current = new Worker(new URL('./vanity.worker.ts', import.meta.url), {
      type: 'module',
    }))
    w.onmessage = ({ data }) => {
      set(data)
      if (data.address || data.error) stop()
    }
    w.onerror = () => {
      stop()
      set({ error: 'Address preview unavailable.' })
    }
    w.postMessage('start')
  }
  return (
    <div className="vanity">
      <div className="between">
        <span>
          Mint suffix <strong>…ora</strong>
        </span>
        <button className="text-button" onClick={start}>
          {busy ? 'Cancel' : state.address ? 'Try again' : 'Generate sample'}
        </button>
      </div>
      {state.address && <code>{state.address}</code>}
      <small>
        {state.error ||
          (busy
            ? state.count?.toLocaleString() + ' attempts · searching on this device…'
            : 'Sample only. No mint is created. Never send funds to a sample address.')}
      </small>
    </div>
  )
}
