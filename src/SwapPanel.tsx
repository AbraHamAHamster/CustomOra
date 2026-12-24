import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUpRight, Info, ShieldAlert } from 'lucide-react'
import { Solana } from './art'
import { small } from './model'
import { rawAmount, routeQuote, swapPair, type Snapshot, type Direction } from './marketData'

type Result = Awaited<ReturnType<typeof routeQuote>>
export function SwapPanel({ data, demo, stale }: { data: Snapshot; demo: boolean; stale: boolean }) {
  const { token: t, chain } = data
  const [side, set] = useState<Direction>('buy'),
    buy = side === 'buy'
  const [amount, enter] = useState(''),
    [sequence, retry] = useState(0)
  const [state, quote] = useState<{ key: string; result?: Result; error?: boolean }>()
  const unit = buy ? 'SOL' : t.symbol,
    output = buy ? t.symbol : 'SOL'
  const raw = rawAmount(amount, buy ? 9 : 6)
  const invalid = amount !== '' && (!raw || (!buy && BigInt(raw) > BigInt(t.supply) * 1000000n))
  const locked = stale || !!t.flagged || !chain || chain.status === 'migrating'
  const key = [side, raw, sequence, t.mint, chain?.marketPool].join('-')
  useEffect(() => {
    quote(undefined)
    if (demo || locked || !raw || invalid) return
    const control = new AbortController()
    let expires: number
    const timer = setTimeout(async () => {
      try {
        const result = await routeQuote(t.mint, side, raw, control.signal)
        if (!control.signal.aborted) {
          quote({ key, result })
          expires = window.setTimeout(() => quote({ key, error: true }), 20000)
        }
      } catch {
        if (!control.signal.aborted) quote({ key, error: true })
      }
    }, 550)
    return () => {
      clearTimeout(timer)
      clearTimeout(expires)
      control.abort()
    }
  }, [demo, locked, key, t.mint, side, raw, invalid])
  const active = state?.key === key && !locked ? state : undefined
  const result = active?.result
  const example =
    demo && raw && !invalid && chain
      ? Number(amount) * (buy ? 1 / chain.priceSol : chain.priceSol)
      : undefined
  const out = example ?? result?.out
  const url = () => {
    const pair = swapPair(t.mint, side)
    return (
      'https://jup.ag/swap/' +
      pair.inputMint +
      '-' +
      pair.outputMint +
      '?inAmount=' +
      encodeURIComponent(amount)
    )
  }
  function change(next: Direction) {
    if (next !== side) {
      set(next)
      enter('')
    }
  }
  const presets = buy
    ? ['0.1', '0.5', '1', '5']
    : t.supply <= 1000
      ? ['0.1', '1', '5', '10']
      : ['100', '1000', '10000', '100000']
  return (
    <section className="mk-panel mk-swap" aria-label="Trade">
      <div className="mk-switch">
        {(['buy', 'sell'] as const).map((s) => (
          <button key={s} data-side={s} aria-pressed={side === s} onClick={() => change(s)}>
            {s === 'buy' ? 'Buy' : 'Sell'}
          </button>
        ))}
      </div>
      {!!t.taxBps && (
        <p className="mk-warn">
          Fixed {t.taxBps / 100}% tax on each token transfer. The creator can collect withheld tokens.
          Check the final amount in your wallet.
        </p>
      )}
      <div className="mk-amount">
        <label htmlFor="mk-amount">You pay</label>
        <div>
          <input
            id="mk-amount"
            aria-label={'Amount in ' + unit}
            placeholder="0.00"
            inputMode="decimal"
            value={amount}
            maxLength={26}
            autoComplete="off"
            onChange={(e) => enter(e.target.value.trim())}
          />
          <b>
            {buy && <Solana />}
            {unit}
          </b>
        </div>
        <div className="mk-presets">
          {presets.map((s) => (
            <button key={s} aria-pressed={s === amount} onClick={() => enter(s)}>
              {Number(s).toLocaleString('en-US')}
            </button>
          ))}
        </div>
      </div>
      <button
        className="mk-invert"
        onClick={() => change(buy ? 'sell' : 'buy')}
        aria-label="Switch trade direction"
      >
        <ArrowDown size={15} />
      </button>
      <div className="mk-amount">
        <span>{demo ? 'Example at spot price' : 'Estimated receive'}</span>
        <div>
          <output aria-live="polite">{out ? small(out) : '—'}</output>
          <b>
            {!buy && <Solana />}
            {output}
          </b>
        </div>
      </div>
      {invalid ? (
        <p className="mk-warn">
          Enter a positive amount with up to {buy ? 9 : 6} decimals
          {buy ? '.' : ' within the token supply.'}
        </p>
      ) : demo ? null : locked ? (
        <p className="mk-warn">
          <ShieldAlert size={14} />
          {t.flagged
            ? 'Jupiter flagged this mint. Trading disabled.'
            : chain?.status === 'migrating'
              ? 'Migration in progress. Wait for the new pool.'
              : 'Waiting for fresh pool data.'}
        </p>
      ) : active?.error ? (
        <p className="mk-warn">Quote expired or no route available.</p>
      ) : result?.impact != null ? (
        <p className={result.impact >= 5 ? 'mk-warn' : ''}>
          Estimated price impact · {result.impact.toFixed(2)}% {result.impact >= 5 ? ' · High impact' : ''}
        </p>
      ) : null}
      {demo ? (
        <button className="mk-cta" disabled>
          Demo · Trading disabled
        </button>
      ) : active?.error && !invalid ? (
        <button className="mk-cta" onClick={() => retry((x) => x + 1)}>
          Refresh quote
        </button>
      ) : result && out && !invalid && raw ? (
        <a
          className="mk-cta"
          href={url()}
          rel="noopener noreferrer"
          target="_blank"
          onClick={(e) => {
            if (Date.now() - result.at >= 20000) {
              e.preventDefault()
              retry((x) => x + 1)
            }
          }}
        >
          Review {side} on Jupiter <ArrowUpRight size={16} />
        </a>
      ) : (
        <button className="mk-cta" disabled>
          {!raw || invalid ? 'Enter amount' : locked ? 'Trading unavailable' : 'Checking Jupiter…'}
        </button>
      )}
      <p>
        <Info size={13} />
        {demo
          ? 'Illustrative amounts exclude fees and price impact.'
          : 'Confirm the mint, amount and final price on Jupiter. Routes may change.'}
      </p>
    </section>
  )
}
