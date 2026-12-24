import { useState, useRef, useEffect } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Coins,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react'
import type { Navigate } from './Home'
import { type LaunchReceipt, validSignature } from './launchRegistry'
import { type Session, signClaim } from './launchWallet'
import { callLaunch, LaunchRefusal } from './launchClient'
import {
  type FeeBalance,
  type FeeReview,
  type FeeStatus,
  type PendingFee,
  tokenUnits,
  claimLimit,
} from './fees'
import './fees.css'

const short = (id: string) => id.slice(0, 6) + '…' + id.slice(-5)
const solCost = (n: number) => (n / 1e9).toFixed(9).replace(/0+$/, '').replace(/\.$/, '') + ' SOL'
const errorText = (e: unknown) =>
  e instanceof LaunchRefusal ? e.message : 'Could not check fees. Please try again.'
const storageKey = (creator: string, mint: string) => 'customora.claim.' + creator + '.' + mint
function pendingClaim(key: string): PendingFee | undefined {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || 'null')
    if (validSignature(stored?.signature) && stored?.plan && Number.isSafeInteger(stored.validUntil))
      return stored
  } catch {
    /* Private browsing can disable storage. */
  }
}
function savePending(key: string, value?: PendingFee) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value))
    else localStorage.removeItem(key)
  } catch {
    /* Confirmation can continue in this tab. */
  }
}
function ReceiptLink({ signature }: { signature: string }) {
  return (
    <a className="fee-link" href={'https://solscan.io/tx/' + signature} target="_blank" rel="noreferrer">
      View on Solscan <ExternalLink size={13} />
    </a>
  )
}

function Balance({ session, token, go }: { session: Session; token: LaunchReceipt; go: Navigate }) {
  const creator = session.address,
    mint = token.mint
  const key = storageKey(creator, mint)
  const [balance, setBalance] = useState<FeeBalance>()
  const [pending, setPending] = useState<PendingFee | undefined>(() => pendingClaim(key))
  const [receipt, setReceipt] = useState<{ signature: string; amount: string }>()
  const [revision, reload] = useState(0)
  const [review, setReview] = useState<FeeReview>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [delayed, setDelayed] = useState(false)
  const action = useRef<AbortController | null>(null)
  const quoteStart = useRef(0)
  useEffect(() => () => action.current?.abort(), [])
  useEffect(() => {
    const c = new AbortController()
    let timer: number
    let polls = 0
    async function check(p: PendingFee) {
      try {
        const status = await callLaunch<FeeStatus>('feeStatus', { creator, mint, pending: p }, c.signal)
        if (c.signal.aborted) return
        if (status.state !== 'pending') {
          if (status.state === 'confirmed') {
            setReceipt({ signature: p.signature, amount: status.amount })
            setError('')
          } else
            setError(
              status.state === 'expired'
                ? 'The approval expired without confirmation. Check Solscan before retrying.'
                : 'The withdrawal failed on Solana. Network fees may still apply.',
            )
          savePending(key)
          setPending(undefined)
          return
        }
      } catch {
        /* A missing RPC response does not mean failure. */
      }
      if (c.signal.aborted) return
      if (++polls >= 20) setDelayed(true)
      else timer = window.setTimeout(() => void check(p), 3500)
    }
    setDelayed(false)
    setBalance(undefined)
    if (pending) void check(pending)
    else {
      setBusy('Checking balances…')
      callLaunch<FeeBalance>('feeBalance', { creator, mint }, c.signal)
        .then((data) => {
          if (!c.signal.aborted) setBalance(data)
        })
        .catch((e) => {
          if (!c.signal.aborted) setError(errorText(e))
        })
        .finally(() => {
          if (!c.signal.aborted) setBusy('')
        })
    }
    return () => {
      c.abort()
      clearTimeout(timer)
    }
  }, [creator, mint, key, revision, pending])

  function refresh() {
    setReview(undefined)
    setError('')
    reload((n) => n + 1)
  }
  async function withdraw() {
    if (!balance || pending || busy || action.current) return
    const c = new AbortController()
    action.current = c
    setError('')
    setReceipt(undefined)
    try {
      const existing = pendingClaim(key)
      if (existing) {
        setPending(existing)
        return
      }
      if (!review) {
        setBusy('Checking the withdrawal…')
        quoteStart.current = Date.now()
        const result = await callLaunch<FeeReview>(
          'feeReview',
          { creator, mint, batch: balance.batch },
          c.signal,
        )
        if (!c.signal.aborted) setReview(result)
        return
      }
      if (Date.now() - quoteStart.current > 45000)
        throw new LaunchRefusal('The review expired. Review the latest fees before signing.')
      setBusy('Waiting for wallet approval…')
      const { signature, wire } = await signClaim(session, mint, review, c.signal)
      c.signal.throwIfAborted()
      const track = { signature, plan: review.plan, validUntil: review.validUntil }
      savePending(key, track)
      setBusy('Submitting withdrawal…')
      try {
        await callLaunch('feeSubmit', { creator, mint, plan: review.plan, wire }, c.signal)
      } catch (e) {
        if (e instanceof LaunchRefusal) {
          savePending(key)
          throw e
        }
        // An uncertain send must be reconciled with this signature, never retried automatically.
      }
      if (!c.signal.aborted) {
        setReview(undefined)
        setPending(track)
      }
    } catch (e) {
      if (c.signal.aborted) return
      setReview(undefined)
      setError(
        review && !(e instanceof LaunchRefusal)
          ? 'Approval cancelled or the wallet could not sign. Nothing submitted.'
          : errorText(e),
      )
    } finally {
      action.current = null
      if (!c.signal.aborted) setBusy('')
    }
  }
  const more = balance && balance.count > claimLimit
  const total = balance ? tokenUnits(balance.total) : '—'
  return (
    <section className="panel fee-balance" aria-label="Withdrawal">
      <div className="fee-row">
        <a className="fee-link" href={'/token/' + mint} onClick={go}>
          {token.symbol} <ArrowUpRight size={15} />
        </a>
        {!pending && (
          <button className="fee-refresh" disabled={!!busy} onClick={refresh}>
            <RefreshCw size={14} /> Refresh
          </button>
        )}
      </div>
      <div aria-live="polite">
        {receipt && (
          <div className="fee-success">
            <CheckCircle2 size={18} />
            <span>
              {receipt.amount === '0'
                ? 'Confirmed with no tokens received. Refresh to check remaining fees.'
                : tokenUnits(receipt.amount) + ' ' + token.symbol + ' claimed'}{' '}
              <ReceiptLink signature={receipt.signature} />
            </span>
          </div>
        )}
        {error && (
          <p className="fee-error" role="alert">
            {error}
          </p>
        )}
        {pending ? (
          <div className="fee-pending">
            <LoaderCircle className="spin" />
            <h2>{delayed ? 'Confirmation delayed' : 'Confirming on Solana'}</h2>
            <p>Check this transaction before trying again. You can return here with the same wallet.</p>
            <ReceiptLink signature={pending.signature} />
            {delayed && (
              <button className="secondary" onClick={refresh}>
                Check confirmation
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="fee-number">
              <span>
                {review
                  ? 'Estimated withdrawal'
                  : balance?.partial
                    ? 'Available on the mint'
                    : 'Available to claim'}
              </span>
              <strong>
                {review ? tokenUnits(review.plan.amount) : total} <small>{token.symbol}</small>
              </strong>
            </div>
            {balance?.partial && (
              <p className="fee-error">
                The RPC could not scan token accounts. Only fees already collected on the mint are shown.
                Refresh to check the rest.
              </p>
            )}
            {review ? (
              <div className="fee-facts">
                <div>
                  <span>Token mint</span>
                  <a
                    className="fee-link"
                    href={'https://solscan.io/token/' + mint}
                    title={mint}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {short(mint)} <ExternalLink size={13} />
                  </a>
                </div>
                <div>
                  <span>Creator wallet</span>
                  <b title={creator}>{short(creator)}</b>
                </div>
                <div>
                  <span>Receiving token account</span>
                  <a
                    className="fee-link"
                    target="_blank"
                    rel="noreferrer"
                    href={'https://solscan.io/account/' + review.destination}
                  >
                    {short(review.destination)} <ExternalLink size={13} />
                  </a>
                </div>
                <div>
                  <span>Network fee</span>
                  <b>{solCost(review.fee)}</b>
                </div>
                {review.plan.createAccount && (
                  <div>
                    <span>New token account rent</span>
                    <b>{solCost(review.rent)}</b>
                  </div>
                )}
                <div>
                  <span>Estimated cost</span>
                  <b>{solCost(review.fee + review.rent)}</b>
                </div>
              </div>
            ) : (
              balance && (
                <div className="fee-facts">
                  <div>
                    <span>Token accounts{!balance.partial ? ' (' + balance.count + ')' : ''}</span>
                    <b>
                      {balance.partial
                        ? 'Unavailable'
                        : tokenUnits(String(BigInt(balance.total) - BigInt(balance.mintAmount)))}
                    </b>
                  </div>
                  <div>
                    <span>Already on mint</span>
                    <b>{tokenUnits(balance.mintAmount)}</b>
                  </div>
                  <div>
                    <span>Transfer tax</span>
                    <b>{token.taxBps! / 100}% · fixed</b>
                  </div>
                </div>
              )
            )}
            {more && (
              <p>
                The next batch covers up to {claimLimit} accounts. Review each remaining batch separately.
              </p>
            )}
            {review && (
              <p>
                Review this mainnet transaction in your wallet. Fees can change before confirmation. Solana
                charges SOL even if a transaction fails.
              </p>
            )}
            {!review && balance?.total === '0' && !balance.partial && (
              <p>No transfer fees are waiting. Refresh after trading activity.</p>
            )}
            {busy ? (
              <div className="fee-loading">
                <LoaderCircle size={17} className="spin" />
                {busy}
              </div>
            ) : (
              balance &&
              balance.total !== '0' && (
                <div className="fee-actions">
                  {review && (
                    <button className="secondary" onClick={refresh}>
                      Back
                    </button>
                  )}
                  <button className="primary" onClick={withdraw}>
                    {review ? 'Approve in wallet' : more ? 'Review next batch' : 'Review claim'}
                    <ArrowRight size={16} />
                  </button>
                </div>
              )
            )}
          </>
        )}
      </div>
    </section>
  )
}

function Portfolio({ session, go }: { session: Session; go: Navigate }) {
  const [tokens, setTokens] = useState<LaunchReceipt[]>()
  const [selected, select] = useState('')
  const [error, fail] = useState('')
  const [revision, reload] = useState(0)
  useEffect(() => {
    const c = new AbortController()
    fail('')
    callLaunch<{ tokens: LaunchReceipt[] }>('feeTokens', { creator: session.address }, c.signal)
      .then(({ tokens }) => {
        if (c.signal.aborted) return
        setTokens(tokens)
        select(
          tokens.find((t) => pendingClaim(storageKey(session.address, t.mint)))?.mint ??
            tokens[0]?.mint ??
            '',
        )
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(errorText(e))
      })
    return () => c.abort()
  }, [session.address, revision])
  const token = tokens?.find((t) => t.mint === selected)
  if (!tokens || !token)
    return (
      <section className="panel fee-empty">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="secondary" onClick={() => reload((n) => n + 1)}>
              Try again
            </button>
          </>
        ) : tokens ? (
          <>
            <Coins />
            <h2>No eligible launches</h2>
            <p>
              This wallet has no finalized Customora launches with a transfer tax. Connect the original
              creator wallet or launch a taxed Meteora token.
            </p>
            <a className="secondary" href="/launchpad?platform=meteora" onClick={go}>
              Open launchpad <ArrowRight size={15} />
            </a>
          </>
        ) : (
          <div className="fee-loading">
            <LoaderCircle className="spin" size={18} />
            Looking up your launches…
          </div>
        )}
      </section>
    )
  return (
    <div className="fee-grid">
      <section className="panel fee-list">
        <div className="fee-row">
          <h2>Your tokens</h2>
          <span>{tokens.length}</span>
        </div>
        {tokens.map((t) => (
          <button
            key={t.mint}
            title={t.mint}
            aria-pressed={t.mint === selected}
            onClick={() => select(t.mint)}
          >
            <span className="fee-monogram">{t.symbol[0]}</span>
            <span className="fee-name">
              <strong>{t.name}</strong>
              <small>
                {t.symbol} · {short(t.mint)}
              </small>
            </span>
            <span>{t.taxBps! / 100}%</span>
            <ChevronRight size={14} />
          </button>
        ))}
      </section>
      <Balance key={token.mint} session={session} token={token} go={go} />
    </div>
  )
}
export function Fees({
  session,
  connect,
  go,
}: {
  session: Session | null
  connect: () => void
  go: Navigate
}) {
  return (
    <main className="fee-page">
      <div className="fee-title">
        <div>
          <h1 tabIndex={-1}>
            Claim fees<span>.</span>
          </h1>
          <p>Withdraw the transfer tax earned by your Customora tokens.</p>
        </div>
        {session && (
          <button onClick={connect}>
            <Wallet size={15} />
            {short(session.address)}
          </button>
        )}
      </div>
      {session ? (
        <Portfolio key={session.address} session={session} go={go} />
      ) : (
        <section className="panel fee-connect">
          <div>
            <div className="fee-badge">
              <img src="/meteora.svg" alt="" />
              Meteora DBC <span>·</span> Token-2022
            </div>
            <h2>Connect your creator wallet</h2>
            <p>See what you’ve earned for each token and check the SOL cost before you approve a claim.</p>
            <button className="primary" onClick={connect}>
              <Wallet size={17} />
              Connect creator wallet
            </button>
          </div>
          <div className="fee-art" aria-hidden="true">
            <i />
            <i />
            <i />
            <img src="/customora-token.webp" alt="" />
          </div>
        </section>
      )}
      <div className="fee-info">
        <section>
          <Coins />
          <h3>Paid in tokens</h3>
          <p>
            With a 3% tax, a transfer of 100 tokens delivers 97. The other 3 can be claimed in that same
            token.
          </p>
        </section>
        <section>
          <ShieldCheck />
          <h3>Creator only</h3>
          <p>
            Only the original creator can withdraw. Your wallet receives the tokens directly, even after
            migration.
          </p>
        </section>
        <section>
          <Wallet />
          <h3>Solana costs</h3>
          <p>Keep SOL for network fees and a one-time rent deposit if you need a new token account.</p>
        </section>
      </div>
      <footer>
        <span>Customora</span>
        <a className="fee-link" href="/explore" onClick={go}>
          Explore tokens <ArrowUpRight size={15} />
        </a>
      </footer>
    </main>
  )
}
