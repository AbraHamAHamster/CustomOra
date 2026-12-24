import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, CheckCircle2, LoaderCircle, TriangleAlert, Wallet } from 'lucide-react'
import { protocols, format, sol, type Launch } from './model'
import { callLaunch, LaunchRefusal } from './launchClient'
import { type Availability, type Intent, type Progress, type Quote } from './launchApi'
import {
  authorize,
  approve,
  logoPixels,
  recovery,
  work,
  type Recovery,
  type Session,
} from './launchWallet'
import type { Signers } from './chain/verify.worker'

const amount = (v: number) => sol(BigInt(v)).replace(/0+$/, '').replace(/\.$/, '') + ' SOL'
const message = (e: unknown) => (e instanceof Error ? e.message : 'Wallet declined or disconnected.')
function txLink(signature: string, label: string) {
  return (
    <a className="launch-tx" target="_blank" rel="noreferrer" href={'https://solscan.io/tx/' + signature}>
      {label} <ArrowUpRight size={14} />
    </a>
  )
}

export function Mainnet({
  d,
  session,
  service,
  refresh,
  close,
}: {
  d: Launch
  session: Session
  service: Availability
  refresh: () => void
  close: () => void
}) {
  const [record, setRecord] = useState<Recovery>()
  const [phase, setPhase] = useState<Progress>()
  const [quote, setQuote] = useState<Quote>()
  const [busy, setBusy] = useState('Checking this device…')
  const [error, setError] = useState('')
  const quotedAt = useRef(0)
  const controller = useRef<AbortController | null>(null)
  const { address } = session
  const plan = record?.spec.d ?? d
  const done = phase?.phase === 'done'
  const waiting = phase?.phase === 'pending' || phase?.phase === 'uploading'
  const ready = phase?.phase === 'ready'
  const step = (phase?.step ?? 0) + 1
  const split = (phase?.steps ?? 0) > 1
  const setup = split && step === 1

  async function run(label: string, fn: (signal: AbortSignal) => Promise<void>) {
    if (controller.current) return
    const task = new AbortController()
    controller.current = task
    setBusy(label)
    setError('')
    try {
      await fn(task.signal)
    } catch (e) {
      if (!task.signal.aborted) setError(message(e))
    } finally {
      if (controller.current === task) {
        controller.current = null
        setBusy('')
      }
    }
  }

  function clear(r: Recovery) {
    return recovery(address, r.spec.d.protocol, { remove: r.id })
  }

  async function prepare(r: Recovery, signal: AbortSignal) {
    setBusy('Checking the transaction and network fees…')
    setQuote(undefined)
    const start = Date.now()
    const q = await callLaunch<Quote>('quote', { id: r.id }, signal)
    signal.throwIfAborted()
    quotedAt.current = start
    setQuote(q)
    return q
  }

  // Resuming an existing mint never requests a wallet signature automatically.
  async function progress(r: Recovery, next: Progress, signal: AbortSignal) {
    signal.throwIfAborted()
    setPhase(next)
    setQuote(undefined)
    if (next.phase === 'done') {
      await clear(r)
      refresh()
    } else if (next.phase === 'ready' && service.enabled) {
      await prepare(r, signal)
    }
  }

  async function check(r: Recovery, signal: AbortSignal) {
    const next = await callLaunch<Progress>('check', { id: r.id }, signal)
    await progress(r, next, signal)
  }
  useEffect(() => {
    void run('Checking this device…', async (signal) => {
      const found = await recovery(address, d.protocol)
      signal.throwIfAborted()
      setRecord(found)
      if (found) await check(found, signal)
    })
    return () => {
      controller.current?.abort()
      controller.current = null
    }
  }, [address, d.protocol])
  useEffect(() => {
    if (!record || !waiting) return
    const timer = setInterval(
      () => void run('Checking confirmation…', (signal) => check(record, signal)),
      4500,
    )
    return () => clearInterval(timer)
  }, [waiting, record])
  function begin() {
    if (!service.enabled || !service.storage || record) return
    const storage = service.storage
    void run('Creating your mint address…', async (signal) => {
      const pixels = await logoPixels(d.image)
      const keys = await work<Signers>(
        { action: 'keys', suffix: d.suffix, meteora: d.protocol === 'meteora' },
        signal,
        (n) => setBusy('Finding an …ora address · ' + format(n) + ' checked'),
      )
      const spec = {
        d: { ...d, image: '' },
        creator: address,
        mint: keys.mint.address,
        config: keys.config?.address ?? '',
      }
      const next = { id: crypto.randomUUID(), keys, spec }
      const intent: Intent = { ...spec, id: next.id, storage, issued: Date.now(), pixels }
      setBusy('Sign the free upload message in your wallet…')
      const signature = await authorize(session, intent)
      signal.throwIfAborted()
      await recovery(address, d.protocol, next)
      setRecord(next)
      refresh()
      setBusy('Publishing your token details…')
      let p: Progress
      try {
        p = await callLaunch<Progress>('begin', { intent, signature }, signal)
      } catch (e) {
        // A timeout can hide a successful upload. Keep its recovery keys.
        if (e instanceof LaunchRefusal && !signal.aborted) {
          try {
            const status = await callLaunch<Progress>('check', { id: next.id }, signal)
            setPhase(status)
          } catch (statusError) {
            if (
              statusError instanceof LaunchRefusal &&
              statusError.message === 'No pending launch found.'
            ) {
              await clear(next)
              setRecord(undefined)
              refresh()
            }
          }
        }
        throw e
      }
      await progress(next, p, signal)
    })
  }
  function sign() {
    if (!record || !quote || !ready || !service.enabled) return
    void run('Checking the instructions for your wallet…', async (signal) => {
      let terms = quote
      const age = Date.now() - quotedAt.current
      if (age > 25000 || age < 0) {
        terms = await prepare(record, signal)
        if (
          terms.cost !== quote.cost ||
          terms.fee !== quote.fee ||
          terms.minimum !== quote.minimum ||
          terms.step !== quote.step ||
          terms.steps !== quote.steps ||
          terms.uri !== quote.uri
        )
          throw Error('Your launch estimate changed. Check the updated amounts before approving.')
      }
      setBusy('Review the transaction in your wallet…')
      const wire = await approve(session, record, terms, signal)
      signal.throwIfAborted()
      setBusy('Sending your transaction to Solana…')
      setQuote(undefined)
      let result: Progress
      try {
        result = await callLaunch<Progress>('submit', { id: record.id, wire }, signal)
      } catch (e) {
        // Require a server status check before a new wallet request.
        setPhase(undefined)
        throw e
      }
      if (result.phase === 'ready' && result.error) setPhase(result)
      else await progress(record, result, signal)
    })
  }
  async function cancel() {
    if (
      !record ||
      busy ||
      waiting ||
      !confirm(
        'Remove this local recovery record? You cannot resume this mint afterward. Public uploads and any setup costs remain.',
      )
    )
      return
    await clear(record)
    refresh()
    close()
  }
  const stage = done ? 3 : !record ? 0 : waiting && phase?.phase === 'pending' && !setup ? 2 : 1
  const previousFailure = phase?.error?.includes('expired without confirmation')
    ? 'The last transaction expired. You can retry this step with the same mint.'
    : phase?.error
  return (
    <div className="stack launch-flow">
      <div className="launch-network">
        <span />
        Solana mainnet · Real SOL
      </div>
      <div>
        <h3>
          {plan.name} · ${plan.symbol}
        </h3>
        <p>
          {protocols[plan.protocol]} · {format(plan.supply)} tokens · {plan.target} SOL migration
        </p>
      </div>
      <ol className="launch-stages" aria-label="Launch progress">
        {['Token details', 'Wallet approval', 'Confirmation'].map((label, i) => (
          <li key={label} aria-current={stage === i ? 'step' : undefined} data-complete={stage > i}>
            {label}
          </li>
        ))}
      </ol>
      <div className="details">
        <div>
          Wallet
          <strong title={address}>
            {address.slice(0, 6)}…{address.slice(-6)}
          </strong>
        </div>
        <div>
          {setup ? 'Creator buy in step 2' : 'Creator buy'}
          <strong>{plan.buy || '0'} SOL</strong>
        </div>
        {!!plan.taxBps && (
          <div>
            Fixed transfer tax<strong>{plan.taxBps / 100}% · creator can collect</strong>
          </div>
        )}
        {quote && (
          <>
            {!setup && quote.minimum !== '0' && (
              <div>
                Minimum tokens{plan.taxBps ? ' after tax' : ''} · 1% slippage
                <strong>{format(Number(quote.minimum) / 1e6, 6)}</strong>
              </div>
            )}
            <div>
              Network fee<strong>{amount(quote.fee)}</strong>
            </div>
            {!!quote.priority && (
              <div>
                Of which priority fee<strong>{amount(quote.priority)}</strong>
              </div>
            )}
            <div className="launch-total">
              Estimated total this step<strong>{amount(quote.cost)}</strong>
            </div>
          </>
        )}
      </div>
      {record && (
        <div className="launch-mint">
          Mint address<code>{record.spec.mint}</code>
        </div>
      )}
      {phase?.setupSignature && txLink(phase.setupSignature, 'Confirmed setup')}
      {phase?.signature && txLink(phase.signature, 'View transaction')}
      {!record && !busy && (
        <>
          {plan.suffix && (
            <p>
              Your browser will find a mint ending in <strong>ora</strong>. This can take a few minutes.
            </p>
          )}
          <p>
            Sign a free message to publish your logo and token details on{' '}
            {service.storage === 'pinata' ? 'IPFS via Pinata' : 'Customora Cloud'}. They may stay public if
            you cancel. You’ll see costs before approving any payment.
          </p>
          <button className="primary" disabled={!service.enabled} onClick={begin}>
            <Wallet size={17} />
            Approve public upload
          </button>
        </>
      )}
      {ready && !busy && (
        <>
          {split &&
            (setup ? (
              <p>
                <strong>1 of 2 · Meteora setup</strong>
                <br />
                Setup costs SOL even if you stop here. A second approval creates your token and pool and
                includes any creator buy.
              </p>
            ) : (
              <p>
                <strong>2 of 2 · Create token and pool</strong>
                <br />
                Setup is confirmed. You won’t pay for it again.
              </p>
            ))}
          {quote && (
            <p>Review the account changes in your wallet. Signing sends this transaction to mainnet.</p>
          )}
        </>
      )}
      {waiting && (
        <p role="status">
          {phase?.phase === 'pending'
            ? 'Waiting for Solana finalization. Keep this tab open. No need to resubmit.'
            : 'Preparing your public token profile…'}
        </p>
      )}
      {done && (
        <>
          <div className="check">
            <CheckCircle2 size={17} />
            Launch finalized and added to Explore.
          </div>
          <a className="primary" href={phase?.receipt ? '/token/' + phase.receipt.mint : '/explore'}>
            {phase?.receipt ? 'View token page' : 'Explore tokens'} <ArrowUpRight size={16} />
          </a>
        </>
      )}
      {busy && !waiting && (
        <p role="status" className="row">
          <LoaderCircle className="spin" size={16} />
          {busy}
        </p>
      )}
      {(error || (previousFailure && !busy)) && (
        <div className="alert" role="alert">
          <TriangleAlert size={16} />
          {error || previousFailure}
        </div>
      )}
      {record && !busy && !done && !waiting && (
        <>
          {ready && quote ? (
            <button className="primary" disabled={!service.enabled} onClick={sign}>
              <Wallet size={16} />
              {setup ? 'Approve setup' : 'Launch token'}
            </button>
          ) : (
            phase?.phase !== 'failed' && (
              <button
                className="primary"
                onClick={() => void run('Checking your launch…', (signal) => check(record, signal))}
              >
                {ready ? 'Retry launch check' : 'Check launch status'}
              </button>
            )
          )}
          <details className="launch-options">
            <summary>Recovery options</summary>
            <p>
              Keep this record to resume on this browser with the same wallet. Removing it permanently
              loses access to this mint.
            </p>
            <button className="text-button forget-launch" onClick={() => void cancel()}>
              Remove recovery record
            </button>
          </details>
        </>
      )}
    </div>
  )
}
