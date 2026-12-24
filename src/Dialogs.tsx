import { useEffect, useRef, useState, type ReactNode } from 'react'
import { getWallets } from '@wallet-standard/app'
import type { Wallet } from '@wallet-standard/base'
import type {
  StandardConnectFeature,
  StandardDisconnectFeature,
  StandardEventsFeature,
} from '@wallet-standard/features'
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileText,
  LoaderCircle,
  TriangleAlert,
  X,
  Wallet as WalletIcon,
  Copy,
} from 'lucide-react'
import type { Availability } from './launchApi'
import { Vanity } from './Vanity'
import {
  type Limits as CurrentLimits,
  buyQuote,
  allocation,
  destinations,
  format,
  metadataIssues,
  plan,
  protocols,
  small,
  type Launch,
  type Limits,
  type Model,
} from './model'

export function Dialog({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal-content">
        <div className="between modal-head">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Close" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Guide() {
  return (
    <div className="guide">
      <h3>Choose a route</h3>
      <p>
        Meteora DBC migrates into DAMM v2. Raydium LaunchLab uses a SOL constant-product configuration and
        migrates into CPMM. Raydium has supply, sale, pool and funding limits.
      </p>
      <h3>Shape the curve</h3>
      <p>
        Gentle, Balanced and Steep sell 65%, 80% and 85% of the unlocked supply. Custom adjusts that share
        from 60% to 85%. Selling more leaves fewer tokens in the pool and makes the final price rise
        faster.
      </p>
      <h3>Read the preview</h3>
      <p>
        FDV means fully diluted valuation, or price times total supply. Hover or use the arrow keys to
        inspect a point. The hatched region represents supply reserved for the pool.
      </p>
      <h3>Set a migration threshold</h3>
      <p>
        The curve must collect that much SOL, net of trading fees, before migration. A higher target
        requires more demand. Liquidity and migration are never guaranteed. Prices are estimates before
        protocol costs and rounding.
      </p>
      <h3>Standard mode and launch limits</h3>
      <p>
        Standard uses an 80 SOL target, 80% for sale and 20% for the pool. It clears vesting, transfer tax
        and hooks. Supply changes units, so a 100-token launch has the same modeled FDV path as a
        billion-token launch. Each token costs 10 million times more.
      </p>
      <p>
        The studio limits the first buy to 5% of unlocked tokens and 20% spot price impact, whichever comes
        first. These checks cannot limit other wallets or future trades. Custom hooks require separate
        review before use.
      </p>
      <h3>Check your plan</h3>
      <p>
        Review and export are free. Sign the public upload message, then review the cost and approve in
        your wallet. Customora checks the transaction automatically. Solana charges fees and account rent.
        For a two-step Meteora launch, you can resume after setup on the same device with the same wallet.
        Keep browser storage intact until the pool is finalized.
      </p>
      <div className="guide-links">
        <a
          target="_blank"
          rel="noreferrer"
          href="https://docs.meteora.ag/core-products/dbc/universal-curve"
        >
          Meteora documentation
          <ArrowUpRight />
        </a>
        <a
          target="_blank"
          rel="noreferrer"
          href="https://docs.raydium.io/products/launchlab/global-config"
        >
          Raydium documentation
          <ArrowUpRight />
        </a>
      </div>
    </div>
  )
}

export function useWallet() {
  const [session, setSession] = useState<{ wallet: Wallet; address: string } | null>(null)
  useEffect(() => {
    if (!session) return
    const api = session.wallet.features as Partial<StandardEventsFeature>
    return api['standard:events']?.on('change', ({ accounts }) => {
      if (!accounts) return
      const acct = accounts.find((a) => a.chains.some((c) => c.startsWith('solana:')))
      setSession(acct ? { ...session, address: acct.address } : null)
    })
  }, [session])
  return { session, setSession }
}
const registry = getWallets()
const solanaWallets = () =>
  registry
    .get()
    .filter((w) => w.chains.some((c) => c.startsWith('solana:')) && w.features['standard:connect'])
export function WalletDialog({
  session,
  setSession,
  close,
  stayOpen,
}: ReturnType<typeof useWallet> & { close: () => void; stayOpen?: boolean }) {
  const [choices, setChoices] = useState(solanaWallets)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    const refresh = () => setChoices(solanaWallets())
    const a = registry.on('register', refresh),
      b = registry.on('unregister', refresh)
    return () => {
      a()
      b()
    }
  }, [])
  const connect = async (w: Wallet) => {
    setBusy(w.name)
    setMessage('')
    try {
      const api = w.features as StandardConnectFeature
      const { accounts } = await api['standard:connect'].connect()
      const acct = accounts.find((a) => a.chains.some((c) => c.startsWith('solana:')))
      if (!acct) throw Error('No address')
      setSession({ wallet: w, address: acct.address })
      if (!stayOpen) close()
    } catch {
      setMessage('Could not connect. Unlock your Solana wallet and try again.')
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="stack">
      {session ? (
        <>
          <p>{session.wallet.name} · Connected</p>
          <button
            className="address secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(session.address)
                setMessage('Address copied.')
              } catch {
                setMessage('Select the address to copy it manually.')
              }
            }}
          >
            {session.address}
            <Copy size={16} />
          </button>
          <button
            className="primary"
            onClick={async () => {
              try {
                await (session.wallet.features as Partial<StandardDisconnectFeature>)[
                  'standard:disconnect'
                ]?.disconnect()
              } catch {
                /* clear local connection regardless */
              }
              setSession(null)
              close()
            }}
          >
            Disconnect wallet
          </button>
        </>
      ) : (
        <>
          <p>Connecting shares your public address. Launching requires separate wallet approvals.</p>
          {choices.length ? (
            choices.map((w) => (
              <button
                className="wallet-choice secondary"
                key={w.name}
                disabled={!!busy}
                onClick={() => connect(w)}
              >
                <img src={w.icon} alt="" />
                {w.name}
                {busy === w.name && <LoaderCircle className="spin" />}
              </button>
            ))
          ) : (
            <div className="empty-state">
              <WalletIcon />
              <h3>No compatible wallet detected</h3>
              <p>
                Open Customora in a browser with a Solana Wallet Standard extension such as Phantom or
                Solflare.
              </p>
              <button
                className="secondary"
                onClick={() => {
                  setChoices(solanaWallets())
                  if (!solanaWallets().length)
                    setMessage('No Solana wallet found. You can still use the studio.')
                }}
              >
                Check again
              </button>
            </div>
          )}
          <button className="text-button" onClick={close}>
            Continue without a wallet
          </button>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  )
}

function useCheck(d: Launch, limits: Limits, blocked: boolean) {
  const [check, setCheck] = useState<{ result?: { startPrice: number }; error?: string }>({})
  useEffect(() => {
    if (blocked) return
    setCheck({})
    const worker = new Worker('/sdk/' + d.protocol + '.js?v=3')
    worker.onmessage = (e) => setCheck(e.data)
    worker.onerror = () => setCheck({ error: 'SDK could not load. Check the build and try again.' })
    worker.postMessage({ draft: { ...d, image: '' }, limits })
    return () => worker.terminate()
  }, [d, limits, blocked])
  return check
}
export function download(d: Launch, limits: CurrentLimits) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(plan(d, limits), null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = 'customora-' + (d.symbol || d.protocol) + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function Review({
  d,
  limits,
  errors,
  model,
  back,
  feed,
  service,
  connected,
  resume,
  launch,
}: {
  d: Launch
  limits: Limits
  errors: string[]
  model: Model | null
  back: () => void
  feed: string
  service: Availability
  connected: boolean
  resume: boolean
  launch: () => void
}) {
  const pending = d.protocol === 'raydium' && feed.startsWith('Checking')
  const { result, error } = useCheck(d, limits, !!errors.length || pending)
  const meta = metadataIssues(d)
  const { sale, pool } = allocation(d)
  return (
    <div className="stack review">
      <div className="token-line">
        {d.image ? <img src={d.image} alt="" /> : <FileText />}
        <div>
          <h3>
            {d.name.trim() || 'Untitled token'}
            {d.symbol ? ' · $' + d.symbol : ''}
          </h3>
          <p>
            {protocols[d.protocol]} → {destinations[d.protocol]}
          </p>
        </div>
      </div>
      {!!d.taxBps && (
        <p className="hint">
          Token-2022 withholds {d.taxBps / 100}% on each transfer, including buys and sells. The fee rounds
          up to the nearest 0.000001 token. The creator can collect those tokens. The tax also reduces
          migration liquidity and stays fixed after migration.
        </p>
      )}
      <div className="details">
        <div>
          Total supply<strong>{format(d.supply)} tokens</strong>
        </div>
        <div>
          Curve
          <strong>
            {d.shape} · {format(sale)}% sold
          </strong>
        </div>
        <div>
          {d.protocol === 'meteora' ? 'Pool before fees' : 'Pool allocation'}
          <strong>
            {format(pool)}% · {format((d.supply * pool) / 100, 4)} tokens
          </strong>
        </div>
        {!!d.lock && (
          <div>
            Vesting<strong>{d.lock}% · 30d cliff + 360d</strong>
          </div>
        )}
        <div>
          Migration threshold<strong>{d.target} SOL</strong>
        </div>
        {model && (
          <div>
            Est. price at migration<strong>{small(model.end / d.supply)} SOL</strong>
          </div>
        )}
        <div>
          Creator buy<strong>{d.buy || '0'} SOL</strong>
        </div>
        {model && d.buy && !errors.length ? (
          <div>
            Share before fees<strong>≤ {format(buyQuote(d, model).pct, 4)}%</strong>
          </div>
        ) : null}
        <div>
          Token standard<strong>{d.hook || d.taxBps ? 'Token-2022' : 'SPL'} · 6 decimals</strong>
        </div>
        <div>
          Transfer tax
          <strong>
            {(d.taxBps ?? 0) / 100}%{d.taxBps ? ' · fixed · creator collects' : ''}
          </strong>
        </div>
        {d.hook && (
          <div>
            Hook program<strong className="break">{d.hook}</strong>
          </div>
        )}
        {d.protocol === 'meteora' ? (
          <>
            <div>
              Curve fee / pool fee<strong>1% / 0.25%</strong>
            </div>
            <div>
              LP permanently locked<strong>100%</strong>
            </div>
          </>
        ) : (
          <p>{feed}</p>
        )}
      </div>
      {errors.length || error ? (
        <div className="alert">
          <TriangleAlert size={18} />
          <div>
            {[...errors, error].filter(Boolean).map((m) => (
              <div key={m}>{m}</div>
            ))}
          </div>
        </div>
      ) : result ? (
        <div className="check">
          <CheckCircle2 size={18} />
          <div>
            <strong>
              {d.protocol === 'meteora'
                ? 'Meteora SDK configuration checked'
                : 'Raydium SDK reserves calculated'}
            </strong>
            <div>Initial price ≈ {small(result.startPrice)} SOL</div>
          </div>
        </div>
      ) : (
        <p className="row">
          <LoaderCircle className="spin" size={17} /> Checking curve with the SDK…
        </p>
      )}
      {!service.enabled && d.suffix && <Vanity />}
      {meta.length > 0 && (
        <div className="hint">Before launch, complete your token details. {meta.join(' ')}</div>
      )}
      {service.enabled ? (
        <>
          {!resume && d.hook && (
            <p>Transfer hooks are available for simulation only. Remove the hook to launch.</p>
          )}
          {!resume && !d.image && <p>Add a logo to launch on mainnet.</p>}
          <button
            className="primary launch-mainnet"
            disabled={
              !resume && (!d.image || !!d.hook || !!meta.length || !!errors.length || !result || pending)
            }
            onClick={launch}
          >
            <WalletIcon size={17} />
            {resume
              ? 'Resume ' + protocols[d.protocol] + ' launch'
              : connected
                ? 'Prepare launch'
                : 'Connect to launch'}
          </button>
          <p>Launching costs SOL. Reviewing or exporting a plan is free.</p>
        </>
      ) : (
        <p>{service.reason ?? 'Simulation only. No funds will move.'}</p>
      )}
      <div className="actions">
        <button className="secondary" onClick={back}>
          Edit settings
        </button>
        <button
          className={service.enabled ? 'secondary' : 'primary'}
          disabled={!result || !!errors.length || pending}
          onClick={() => download(d, limits)}
        >
          <Download />
          Export plan
        </button>
      </div>
    </div>
  )
}
