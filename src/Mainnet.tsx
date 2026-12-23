import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, CheckCircle2, LoaderCircle, ShieldCheck, TriangleAlert, Wallet } from 'lucide-react'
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
  const [consent, setConsent] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const { address } = session
  const plan = record?.spec.d ?? d
  const setStatus = async (p: Progress) => {
    setPhase(p)
    setQuote(undefined)
    if (p.phase === 'done') {
      await recovery(address, null)
      refresh()
    }
  }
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
  const check = (r: Recovery, signal: AbortSignal) =>
    callLaunch<Progress>('check', { id: r.id }, signal).then(setStatus)
  useEffect(() => {
    void run('Checking this device…', async (signal) => {
      const found = await recovery(address)
      if (signal.aborted) return
      setRecord(found)
      if (found) await check(found, signal)
    })
    return () => {
      controller.current?.abort()
      controller.current = null
    }
  }, [address])
  useEffect(() => {
    if (!record || !['pending', 'uploading'].includes(phase?.phase ?? '')) return
    const timer = setInterval(
      () => void run('Checking confirmation…', (signal) => check(record, signal)),
      5500,
    )
    return () => clearInterval(timer)
  }, [phase, record])
  function begin() {
    if (!consent || !service.enabled || !service.storage || record) return
    const storage = service.storage
    void run('Generating the mint on this device…', async (signal) => {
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
      setBusy('Approve the upload message in your wallet…')
      const signature = await authorize(session, intent)
      signal.throwIfAborted()
      await recovery(address, next)
      setRecord(next)
      refresh()
      setBusy('Publishing metadata and preparing the launch…')
      try {
        const p = await callLaunch<Progress>('begin', { intent, signature }, signal)
        await setStatus(p)
      } catch (e) {
        // Never discard signing keys after a timeout or a potentially accepted request.
        if (e instanceof LaunchRefusal && !signal.aborted) {
          try {
            await check(next, signal)
          } catch (statusError) {
            if (
              statusError instanceof LaunchRefusal &&
              statusError.message === 'No pending launch found.'
            ) {
              await recovery(address, null)
              setRecord(undefined)
              setConsent(false)
              refresh()
            }
          }
        }
        throw e
      }
    })
  }
  function simulate() {
    if (!record) return
    setQuote(undefined)
    void run('Simulating on Solana mainnet…', async (signal) => {
      const next = await callLaunch<Quote>('quote', { id: record.id }, signal)
      setQuote(next)
    })
  }
  function sign() {
    if (!record || !quote) return
    void run('Verifying instructions and requesting wallet approval…', async (signal) => {
      const wire = await approve(session, record, quote, signal)
      signal.throwIfAborted()
      setBusy('Sending signed transaction…')
      setQuote(undefined)
      try {
        await setStatus(await callLaunch<Progress>('submit', { id: record.id, wire }, signal))
      } catch (e) {
        setPhase(undefined)
        throw e
      }
    })
  }
  const done = phase?.phase === 'done'
  const waiting = phase?.phase === 'pending' || phase?.phase === 'uploading'
  const ready = phase?.phase === 'ready'
  const step = phase ? phase.step + 1 : 1
  const split = (phase?.steps ?? 0) > 1
  const setup = split && step === 1
  const cancel = async () => {
    if (
      busy ||
      waiting ||
      !confirm(
        'Remove this local recovery record? You cannot resume this mint afterward. Public uploads and any setup costs remain.',
      )
    )
      return
    await recovery(address, null)
    refresh()
    close()
  }
  return (
    <div className="stack launch-flow">
      <div className="launch-network">
        <span />
        Solana mainnet · Real SOL
      </div>
      <h3>
        {plan.name} · ${plan.symbol}
      </h3>
      <p>
        {protocols[plan.protocol]} · {format(plan.supply)} tokens · {plan.target} SOL migration
      </p>
      <div className="details">
        <div>
          Wallet
          <strong title={address}>
            {address.slice(0, 6)}…{address.slice(-6)}
          </strong>
        </div>
        <div>
          Creator buy<strong>{plan.buy || '0'} SOL</strong>
        </div>
        <div>
          Sale share of unlocked supply<strong>{plan.sell}%</strong>
        </div>
        <div>
          Vested supply<strong>{plan.lock}%</strong>
        </div>
        {quote && (
          <>
            <div>
              Estimated wallet cost, this step<strong>{amount(quote.cost)}</strong>
            </div>
            <div>
              Network fee included<strong>{amount(quote.fee)}</strong>
            </div>
            {!setup && quote.minimum !== '0' && (
              <div>
                Minimum tokens · 1% slippage<strong>{format(Number(quote.minimum) / 1e6, 6)}</strong>
              </div>
            )}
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
              Finding a mint ending in <strong>ora</strong> can take a few minutes. Turn it off in Advanced
              settings for a faster launch.
            </p>
          )}
          <p>
            Sign a message to approve the public upload. This costs no SOL. You’ll review the network
            simulation before any payment.
          </p>
          {plan.protocol === 'meteora' && (
            <p>
              Some launches use two transactions. If the second fails, setup costs remain. Resume on this
              device with the same wallet.
            </p>
          )}
          <label className="launch-consent">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />I
            agree to publish my logo and token details on{' '}
            {service.storage === 'pinata' ? 'IPFS via Pinata' : 'Customora Cloud'}. They may remain public
            even if I cancel.
          </label>
          <button className="primary" disabled={!consent || !service.enabled} onClick={begin}>
            <Wallet size={17} />
            Authorize public upload
          </button>
        </>
      )}
      {ready && (
        <>
          <strong>
            {split ? 'Step ' + step + ' of 2 · ' : ''}
            {setup ? 'Create Meteora configuration' : 'Create token and pool'}
          </strong>
          {setup && (
            <p>
              This setup costs real SOL. A separate approval creates your token. Keep this browser’s
              storage until both steps finish.
            </p>
          )}
          {quote && (
            <p>
              Fees and account rent are estimates. Check the wallet’s balance changes before signing.
              Approval sends this transaction to mainnet.
            </p>
          )}
          {quote && (
            <button disabled={!!busy} className="primary" onClick={sign}>
              <Wallet size={16} />
              {setup ? 'Approve and send setup' : 'Approve and launch'}
            </button>
          )}
          <button disabled={!!busy} className={quote ? 'secondary' : 'primary'} onClick={simulate}>
            <ShieldCheck size={16} />
            {quote ? 'Refresh simulation' : 'Simulate transaction'}
          </button>
        </>
      )}
      {waiting && (
        <p>
          {phase?.phase === 'pending'
            ? 'Waiting for Solana finalization. No need to resubmit.'
            : 'Preparing your public token profile…'}
        </p>
      )}
      {done && (
        <div className="check">
          <CheckCircle2 size={17} />
          Launch finalized and added to Explore.
        </div>
      )}
      {done && (
        <a className="primary" href={phase?.receipt ? '/token/' + phase.receipt.mint : '/explore'}>
          {phase?.receipt ? 'View token page' : 'Explore tokens'} <ArrowUpRight size={16} />
        </a>
      )}
      {busy && (
        <p role="status" className="row">
          <LoaderCircle className="spin" size={16} />
          {busy}
        </p>
      )}
      {(error || (!quote && phase?.error)) && (
        <div className="alert" role="alert">
          <TriangleAlert size={16} />
          {error || phase?.error}
        </div>
      )}
      {!done && !busy && record && (
        <>
          <button
            className="text-button"
            onClick={() => void run('Checking status…', (signal) => check(record, signal))}
          >
            Check status
          </button>
          {!waiting && (
            <button className="text-button forget-launch" onClick={() => void cancel()}>
              Remove recovery record
            </button>
          )}
        </>
      )}
    </div>
  )
}
