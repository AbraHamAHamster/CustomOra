import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  LockKeyhole,
  RefreshCw,
  Send,
  TrendingUp,
  X as Close,
} from 'lucide-react'
import { validMint } from './launchRegistry'
import { allocation, compact, destinations, format, small, initial } from './model'
import type { Navigate } from './Home'
import { sampleMarket } from './marketDemo'
import { getSnapshot, historyFor, type Trade, type Snapshot, type Candle, type Period } from './marketData'
import { MarketChart } from './MarketChart'
import { SwapPanel } from './SwapPanel'
import './market.css'

const fmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 })
const usd = (n?: number) => (n == null ? '—' : '$' + (n > 0 && n < 0.01 ? small(n) : fmt.format(n)))
const short = (s: string) => s.slice(0, 5) + '…' + s.slice(-5)
const solscan = 'https://solscan.io/'
const stamp = (t: number) =>
  new Date(t).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
const out = { rel: 'noreferrer noopener', target: '_blank' }

function useMarket(mint: string, demo: boolean, period: Period, attempt: number) {
  const [state, set] = useState<Snapshot | null>()
  const [error, fail] = useState(false),
    [busy, refresh] = useState(false)
  const [exampleTime] = useState(Date.now)
  const [history, publish] = useState<{ id: string; candles: Candle[] | null; trades: Trade[] | null }>()
  const [stale, mark] = useState(false)
  useEffect(() => {
    if (demo || !validMint(mint)) return
    let timer: number, current: AbortController | undefined
    const stop = () => {
      clearTimeout(timer)
      current?.abort()
    }
    async function load() {
      stop()
      if (document.hidden) return
      const ctrl = new AbortController()
      current = ctrl
      refresh(true)
      try {
        const r = await getSnapshot(mint, ctrl.signal)
        if (!ctrl.signal.aborted) {
          set(r)
          fail(false)
          mark(false)
        }
      } catch {
        if (!ctrl.signal.aborted) fail(true)
      } finally {
        if (!ctrl.signal.aborted) {
          refresh(false)
          timer = window.setTimeout(load, 20000)
        }
      }
    }
    const visibility = () => {
      if (document.hidden) {
        stop()
        mark(true)
      } else void load()
    }
    void load()
    document.addEventListener('visibilitychange', visibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [mint, demo, attempt])
  const pool = state?.chain?.marketPool
  const id = pool + '-' + period
  useEffect(() => {
    if (!pool || demo) return
    const ctrl = new AbortController()
    void historyFor(mint, pool, period, ctrl.signal)
      .then((value) => {
        if (!ctrl.signal.aborted) publish({ ...value, id })
      })
      .catch(() => {
        if (!ctrl.signal.aborted) publish({ candles: null, trades: null, id })
      })
    return () => ctrl.abort()
  }, [mint, period, pool, id, demo, state?.checked])
  useEffect(() => {
    if (!state) return
    const handle = setTimeout(
      () => mark(true),
      Math.max(0, 45000 - (Date.now() - (state.chain?.observed ?? state.checked))),
    )
    return () => clearTimeout(handle)
  }, [state])
  if (demo)
    return {
      ...sampleMarket(exampleTime, period),
      busy: false,
      error: false,
      stale: false,
      loading: false,
    }
  const current = history?.id === id && pool ? history : undefined
  return {
    snapshot: validMint(mint) ? state : null,
    candles: current?.candles ?? null,
    trades: current?.trades ?? null,
    busy,
    error,
    stale: stale || error,
    loading: !!pool && !current,
  }
}

function Identity({ data, demo, notice }: { data: Snapshot; demo: boolean; notice: (s: string) => void }) {
  const { token: t, profile: p } = data
  const [failed, fail] = useState(false)
  const [copied, copy] = useState('')
  useEffect(() => {
    if (copied) {
      const timer = setTimeout(() => copy(''), 1600)
      return () => clearTimeout(timer)
    }
  }, [copied])
  async function save(type: string) {
    const value = type === 'mint' ? t.mint : location.origin + '/token/' + t.mint
    try {
      await navigator.clipboard.writeText(value)
      copy(type)
    } catch {
      notice('Could not copy. Use the address below.')
    }
  }
  return (
    <div className="mk-info">
      <div className="mk-avatar">
        {t.icon && !t.flagged && !failed ? (
          <img alt="" src={t.icon} referrerPolicy="no-referrer" onError={() => fail(true)} />
        ) : (
          t.symbol[0]
        )}
      </div>
      <div className="mk-name">
        <div>
          <h1 tabIndex={-1} dir="auto">
            {t.name}
          </h1>
          <b>${t.symbol}</b>
        </div>
        <div className="mk-venue">
          <img src={t.protocol === 'meteora' ? '/meteora.svg' : '/raydium.png'} alt="" />
          {t.platform}
          {!demo && (
            <button title={t.mint} aria-label="Copy mint address" onClick={() => save('mint')}>
              {short(t.mint)}
              {copied === 'mint' ? <Check size={13} /> : <Copy size={13} />}
            </button>
          )}
        </div>
      </div>
      <div className="mk-tools">
        {!t.flagged && (
          <>
            {p.website && (
              <a href={p.website} {...out} title={p.website} aria-label="Creator website">
                <Globe size={16} />
              </a>
            )}
            {p.twitter && (
              <a href={p.twitter} {...out} title={p.twitter} aria-label="Creator on X">
                <Close size={17} />
              </a>
            )}
            {p.telegram && (
              <a href={p.telegram} {...out} title={p.telegram} aria-label="Creator on Telegram">
                <Send size={16} />
              </a>
            )}
          </>
        )}
        <button onClick={() => save('link')} aria-label="Copy token page link">
          {copied === 'link' ? <Check size={16} /> : <Link2 size={16} />}
          {copied === 'link' ? 'Copied' : 'Share'}
        </button>
      </div>
    </div>
  )
}

function Migration({ data, demo }: { data: Snapshot; demo: boolean }) {
  const { profile: p, token: t, chain: c } = data
  const pct = c ? Math.min((c.raised / c.target) * 100, 100) : null
  const migrated = c?.status === 'migrated'
  const split = allocation({ ...initial, ...p })
  return (
    <section className="mk-panel mk-progress">
      <div className="mk-title">
        <h2>Migration</h2>
        <strong>{pct === null ? '—' : format(pct, 2) + '%'}</strong>
      </div>
      <div className="mk-destination">
        {p.shape} curve <ChevronRight size={13} />
        {destinations[t.protocol]}
      </div>
      <div
        className="mk-track"
        role="progressbar"
        aria-label="Migration progress"
        aria-valuenow={pct ?? undefined}
      >
        <i style={{ width: (pct ?? 0) + '%' }} />
      </div>
      <div className="mk-raised">
        {c ? (migrated ? 'Target met' : small(c.raised) + ' SOL') : '—'}
        <span>{p.target} SOL</span>
      </div>
      <p>
        {!c
          ? 'Pool reading unavailable.'
          : migrated
            ? 'Migrated to ' + destinations[t.protocol]
            : c.status === 'migrating'
              ? 'Target reached. Migration pending.'
              : small(Math.max(c.target - c.raised, 0)) + ' SOL to migration'}
      </p>
      <dl>
        <div>
          <dt>For sale</dt>
          <dd>{split.sale}%</dd>
        </div>
        <div>
          <dt>Pool</dt>
          <dd>{split.pool}%</dd>
        </div>
        <div>
          <dt>Vested</dt>
          <dd>{p.lock}%</dd>
        </div>
      </dl>
      {p.lock > 0 && (
        <p>
          <LockKeyhole size={14} />
          {format((t.supply * p.lock) / 100)} tokens · 30-day cliff after migration, then{' '}
          {t.protocol === 'meteora' ? '12 installments over 360 days.' : 'linear release over 360 days.'}
        </p>
      )}
      {!demo && c && (
        <a className="mk-link" {...out} href={solscan + 'account/' + c.marketPool}>
          View pool on Solscan <ArrowUpRight size={13} />
        </a>
      )}
    </section>
  )
}

function Trades({
  data,
  trades,
  demo,
  loading,
}: {
  data: Snapshot
  trades: Trade[] | null
  demo: boolean
  loading: boolean
}) {
  const [tab, select] = useState('Trades')
  const { token: t } = data
  const activity = [
    ...data.activity.filter((x) => x.signature !== t.signature),
    { signature: t.signature, time: t.launchedAt },
  ]
  return (
    <section className="mk-panel mk-activity">
      <div className="mk-tabs">
        {['Trades', 'Transactions', 'Token info'].map((k) => (
          <button key={k} aria-pressed={k === tab} onClick={() => select(k)}>
            {k}
          </button>
        ))}
      </div>
      {tab === 'Token info' ? (
        <div className="mk-about">
          <p dir="auto">{data.profile.description || 'No description supplied.'}</p>
          <p>
            Total supply · {format(t.supply)} {t.symbol}
          </p>
          <p>
            Transfer tax · {(t.taxBps ?? 0) / 100}%
            {t.taxBps ? ' · fixed after migration · creator can collect withheld tokens' : ''}
          </p>
          {demo ? (
            <p>Sample profile · No real mint or wallet.</p>
          ) : (
            <>
              <p>
                Mint{' '}
                <a {...out} href={solscan + 'token/' + t.mint}>
                  {t.mint} ↗
                </a>
              </p>
              <p>
                Creator{' '}
                <a {...out} href={solscan + 'account/' + data.profile.creator}>
                  {data.profile.creator} ↗
                </a>
              </p>
              <p>
                Launched {stamp(t.launchedAt)} ·{' '}
                <a {...out} href={solscan + 'tx/' + t.signature}>
                  Finalized transaction
                </a>
              </p>
              <p>Verify the mint and creator-supplied links. Anyone can reuse a token name.</p>
            </>
          )}
        </div>
      ) : tab === 'Transactions' ? (
        demo ? (
          <p className="mk-gap">This demo has no on-chain transactions.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Type</th>
                <th>Signature</th>
              </tr>
            </thead>
            <tbody>
              {activity.map((tx) => (
                <tr key={tx.signature}>
                  <td>{tx.time ? stamp(tx.time) : '—'}</td>
                  <td>{tx.signature === t.signature ? 'Launch' : 'Pool activity'}</td>
                  <td>
                    <a {...out} href={solscan + 'tx/' + tx.signature}>
                      {short(tx.signature)} <ExternalLink size={12} />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      ) : trades?.length ? (
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Side</th>
              <th>USD</th>
              <th className="mk-extra">{t.symbol}</th>
              <th className="mk-extra">SOL</th>
              <th>Trader</th>
              <th aria-label="Transaction" />
            </tr>
          </thead>
          <tbody>
            {trades.map((r, i) => (
              <tr key={r.signature + i}>
                <td title={stamp(r.time)}>{new Date(r.time).toLocaleTimeString('en-GB')}</td>
                <td className={r.side === 'buy' ? 'mint-up' : 'mint-down'}>
                  {r.side === 'buy' ? 'Buy' : 'Sell'}
                </td>
                <td>{usd(r.usd)}</td>
                <td className="mk-extra">{fmt.format(r.amount)}</td>
                <td className="mk-extra">{small(r.sol)}</td>
                <td>
                  {demo ? (
                    r.account
                  ) : (
                    <a {...out} href={solscan + 'account/' + r.account}>
                      {short(r.account)}
                    </a>
                  )}
                </td>
                <td>
                  {!demo && (
                    <a aria-label="Trade on Solscan" {...out} href={solscan + 'tx/' + r.signature}>
                      <ExternalLink size={13} />
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mk-gap">
          {loading ? 'Looking for trades…' : trades ? 'No indexed trades yet.' : 'Trade feed unavailable.'}{' '}
          <button onClick={() => select('Transactions')}>See transactions</button>
        </p>
      )}
    </section>
  )
}

export function TokenPage({
  mint,
  go,
  notice,
}: {
  mint: string
  go: Navigate
  notice: (s: string) => void
}) {
  const [period, select] = useState<Period>('5m'),
    [attempt, retry] = useState(0)
  const demo = mint === 'demo'
  const {
    snapshot: data,
    busy,
    candles,
    trades,
    stale,
    loading,
    error,
  } = useMarket(mint, demo, period, attempt)
  const t = data?.token
  useEffect(() => {
    document.title = t
      ? t.symbol + ' · ' + t.name + (demo ? ' demo' : '') + ' · Customora'
      : 'Token market · Customora'
  }, [t?.symbol, t?.name, demo])
  const back = (
    <a href="/explore" onClick={go}>
      <ArrowLeft size={14} />
      Explore tokens
    </a>
  )
  if (!data || !t)
    return (
      <main className="mk">
        <div className="shell mk-missing">
          <img src="/customora.svg" alt="" />
          <h1 tabIndex={-1}>
            {error ? 'Couldn’t load this token' : data === null ? 'Token not listed' : 'Checking launch…'}
          </h1>
          <p>
            {error
              ? 'The registry is unavailable. Try again shortly.'
              : data === null
                ? 'Only finalized Customora launches have a market page.'
                : 'Looking for a finalized Customora launch.'}
          </p>
          {error && (
            <button className="mk-link" disabled={busy} onClick={() => retry((x) => x + 1)}>
              Retry
            </button>
          )}
          {back}
        </div>
      </main>
    )
  const c = data.chain
  return (
    <main className="mk">
      <div className="shell home-shell">
        <div className="mk-breadcrumb">
          {back}
          <ChevronRight size={13} />
          <bdi>{t.symbol}</bdi>
          {demo ? (
            <span className="mk-demo">Demo · Sample data</span>
          ) : (
            <button className="mk-live" disabled={busy} onClick={() => retry((x) => x + 1)}>
              <i className={stale || !c ? 'late' : ''} />
              {stale
                ? 'Stale'
                : busy
                  ? 'Updating'
                  : c
                    ? 'Updated ' + new Date(data.checked).toLocaleTimeString('en-GB')
                    : 'Partial data'}
              <RefreshCw size={13} />
            </button>
          )}
        </div>
        <Identity data={data} demo={demo} notice={notice} />
        <div className="mk-stats">
          <div>
            <span>
              {t.price == null && c?.status === 'active' ? 'Pool price' : 'Price'}
              {t.change != null ? ' · 5m' : ''}
            </span>
            <strong>
              {t.price != null
                ? '$' + small(t.price)
                : c?.status === 'active'
                  ? small(c.priceSol) + ' SOL'
                  : '—'}
              {t.change != null && (
                <small className={t.change >= 0 ? 'mint-up' : 'mint-down'}>
                  {t.change > 0 ? '+' : ''}
                  {format(t.change)}%
                </small>
              )}
            </strong>
          </div>
          {Object.entries({
            'Market cap': usd(t.marketCap),
            Liquidity: usd(t.liquidity),
            'Volume · 24h': usd(t.volume),
            Holders: t.holders == null ? '—' : format(t.holders, 0),
            FDV: usd(t.fdv),
          }).map(([k, v]) => (
            <div key={k}>
              <span>{k}</span>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        {(stale || t.flagged) && (
          <p className="mk-warn" role="status">
            {t.flagged
              ? 'Jupiter flagged this token as suspicious. Trading disabled.'
              : 'Data may be out of date. Quotes are paused until the next update.'}
          </p>
        )}
        <div className="mk-layout">
          <MarketChart
            data={data}
            period={period}
            select={select}
            bars={candles}
            demo={demo}
            loading={loading}
          />
          <aside>
            <SwapPanel data={data} demo={demo} stale={stale} />
            <Migration data={data} demo={demo} />
            <section className="mk-panel mk-creator">
              <div className="mk-title">
                <h2>Creator</h2>
                {demo ? (
                  <span>Sample wallet</span>
                ) : (
                  <a {...out} href={solscan + 'account/' + data.profile.creator}>
                    {short(data.profile.creator)}
                    <ArrowUpRight size={14} />
                  </a>
                )}
              </div>
              <p>
                Supply · {compact(t.supply)} {t.symbol}
              </p>
            </section>
          </aside>
          <Trades data={data} trades={trades} demo={demo} loading={loading} />
        </div>
        <div className="mk-sources">
          <TrendingUp size={14} />
          {demo
            ? 'Demo only · Ember uses simulated activity.'
            : 'Jupiter · GeckoTerminal · Solana mainnet. Figures may be delayed. A dash means data is unavailable.'}
        </div>
      </div>
    </main>
  )
}
