import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleAlert,
  Copy,
  Info,
  Pause,
  Play,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react'
import { Dialog } from './Dialogs'
import { Solana } from './art'
import {
  fetchListing,
  interval,
  validMint,
  venues,
  watchLimit,
  type Listing,
  type Token,
} from './tokenFeed'

const watchKey = 'customora.watch.v1'
function readWatch(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(watchKey) ?? '[]')
    return Array.isArray(raw) ? [...new Set(raw.filter(validMint))].slice(0, watchLimit) : []
  } catch {
    return []
  }
}

function useFeed(watch: string[]) {
  const [listing, setListing] = useState<Listing>()
  const [paused, setPaused] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  const watchRef = useRef(watch)
  useEffect(() => {
    watchRef.current = watch
  }, [watch])
  useEffect(() => {
    let timer: number
    let current: AbortController | undefined
    const stop = () => {
      clearTimeout(timer)
      current?.abort()
    }
    async function update() {
      stop()
      if (document.hidden) return
      const controller = new AbortController()
      current = controller
      setBusy(true)
      try {
        const data = await fetchListing(watchRef.current, controller.signal)
        if (controller.signal.aborted) return
        setListing(data)
        setError(false)
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        if (!controller.signal.aborted) {
          setBusy(false)
          if (!paused) timer = window.setTimeout(update, interval)
        }
      }
    }
    const visible = () => {
      if (document.hidden) {
        stop()
        setBusy(false)
      } else if (!paused) void update()
    }
    // Let a discarded React mount or a quick route change cancel before starting network work.
    if (!paused || attempt > 0) timer = window.setTimeout(update, 50)
    else setBusy(false)
    document.addEventListener('visibilitychange', visible)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', visible)
    }
  }, [paused, attempt])
  return {
    listing,
    paused,
    busy,
    error,
    refresh: () => retry((x) => x + 1),
    toggle: () => {
      retry(0)
      setPaused((x) => !x)
    },
  }
}

const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 })
const shortMint = (id: string) => id.slice(0, 5) + '…' + id.slice(-5)
const amount = (n?: number) =>
  n == null ? '—' : Math.abs(n) >= 1e15 ? n.toExponential(2) : short.format(n)
const money = (n?: number) => (n == null ? '—' : n > 0 && n < 0.01 ? '<$0.01' : '$' + amount(n))
const price = (n?: number) =>
  n == null
    ? '—'
    : n > 0 && n < 0.0000001
      ? '$' + n.toExponential(3)
      : n >= 1e6
        ? money(n)
        : '$' + n.toLocaleString('en-US', { maximumSignificantDigits: 4, maximumFractionDigits: 12 })
function age(t: number | undefined, now: number) {
  if (!t) return '—'
  const seconds = Math.max(0, Math.floor((now - t) / 1000))
  if (seconds < 60) return seconds + 's'
  if (seconds < 3600) return Math.floor(seconds / 60) + 'm'
  if (seconds < 86400) return Math.floor(seconds / 3600) + 'h'
  return Math.floor(seconds / 86400) + 'd'
}
function Change({ value }: { value?: number }) {
  if (value == null) return <>—</>
  return (
    <span className={value > 0 ? 'gain' : value < 0 ? 'loss' : ''}>
      {value > 0 ? '+' : ''}
      {amount(value)}%
    </span>
  )
}

function Avatar({ token }: { token: Token }) {
  const [failed, setFailed] = useState('')
  const hue = Array.from(token.mint.slice(0, 5)).reduce((n, c) => n * 7 + c.charCodeAt(0), 0) % 360
  return (
    <div className="mint-art" aria-hidden="true" style={{ '--hue': hue } as CSSProperties}>
      {!token.flagged && token.icon && token.icon !== failed ? (
        <img
          loading="lazy"
          alt=""
          src={token.icon}
          referrerPolicy="no-referrer"
          onError={() => setFailed(token.icon!)}
        />
      ) : (
        Array.from(token.symbol)[0]?.toUpperCase()
      )}
    </div>
  )
}
function Venue({ label }: { label: string }) {
  const icon = label === venues.meteora ? '/meteora.svg' : label === venues.raydium ? '/raydium.png' : null
  return (
    <span className="token-venue">
      {icon ? <img src={icon} alt="" /> : <Solana />}
      {label}
    </span>
  )
}
function CopyMint({ mint, full = false }: { mint: string; full?: boolean }) {
  const [status, update] = useState<'copied' | 'failed'>()
  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => update(undefined), 2200)
    return () => clearTimeout(timer)
  }, [status])
  return (
    <button
      type="button"
      title={mint}
      className="copy-mint"
      aria-label={'Copy mint address ' + mint}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(mint)
          update('copied')
        } catch {
          update('failed')
        }
      }}
    >
      {full && <code>{mint}</code>}
      {status === 'copied' ? <Check size={14} /> : <Copy size={14} />}
      {status && (
        <span role="status">{status === 'copied' ? 'Copied' : 'Select the address to copy'}</span>
      )}
    </button>
  )
}

function Trades({ token: t }: { token: Token }) {
  if (t.buys == null && t.sells == null) return <>—</>
  const sum = (t.buys ?? 0) + (t.sells ?? 0)
  return (
    <div className="trades">
      <div>
        <span>{amount(t.buys)}</span>
        <span>{amount(t.sells)}</span>
      </div>
      <i>
        {sum > 0 && t.buys != null && t.sells != null && (
          <b style={{ width: (100 * t.buys) / sum + '%' }} />
        )}
      </i>
    </div>
  )
}

function Details({
  token: t,
  updated,
  close,
  saved,
  toggle,
}: {
  token: Token
  updated: number
  close: () => void
  saved: boolean
  toggle: () => void
}) {
  return (
    <Dialog title="Token details" close={close}>
      <div className="token-details">
        <div className="detail-title">
          <Avatar token={t} />
          <div>
            <h3 dir="auto">{t.symbol}</h3>
            <p dir="auto">{t.name}</p>
          </div>
          <button className="star" aria-label="Watch token" aria-pressed={saved} onClick={toggle}>
            <Star size={21} fill={saved ? 'currentColor' : 'none'} />
          </button>
        </div>
        <span className="detail-label">Solana mint address</span>
        <CopyMint mint={t.mint} full />
        <dl>
          <div>
            <dt>Launchpad</dt>
            <dd>
              <Venue label={t.platform} />
            </dd>
          </div>
          <div>
            <dt>Price</dt>
            <dd>{price(t.price)}</dd>
          </div>
          <div>
            <dt>5m change</dt>
            <dd>
              <Change value={t.change} />
            </dd>
          </div>
          <div>
            <dt>Fully diluted value</dt>
            <dd>{money(t.fdv)}</dd>
          </div>
          <div>
            <dt>Liquidity</dt>
            <dd>{money(t.liquidity)}</dd>
          </div>
          <div>
            <dt>Total supply</dt>
            <dd>{amount(t.supply)}</dd>
          </div>
          <div>
            <dt>Holders</dt>
            <dd>{amount(t.holders)}</dd>
          </div>
          <div>
            <dt>Buys / sells · 5m</dt>
            <dd>
              {amount(t.buys)} / {amount(t.sells)}
            </dd>
          </div>
          {t.created && (
            <div>
              <dt>Mint created</dt>
              <dd>{new Date(t.created).toLocaleString()}</dd>
            </div>
          )}
          {t.firstPool && (
            <div>
              <dt>Pool created</dt>
              <dd>{new Date(t.firstPool).toLocaleString()}</dd>
            </div>
          )}
          <div>
            <dt>Snapshot</dt>
            <dd>{new Date(updated).toLocaleTimeString()}</dd>
          </div>
          <div>
            <dt>Listed by</dt>
            <dd>{t.origin}</dd>
          </div>
        </dl>
        <p className="token-warning">
          <CircleAlert size={16} />
          {t.flagged ? 'Jupiter flagged this token as suspicious. ' : ''}Anyone can duplicate a name or
          symbol. Verify the mint address independently.
        </p>
        <div className="detail-links">
          <a href={'https://solscan.io/token/' + t.mint} target="_blank" rel="noreferrer">
            Solscan <ArrowUpRight size={15} />
          </a>
          <a href={'https://dexscreener.com/solana/' + t.mint} target="_blank" rel="noreferrer">
            DEX Screener <ArrowUpRight size={15} />
          </a>
        </div>
      </div>
    </Dialog>
  )
}

const tabs = ['All tokens', 'Meteora', 'Raydium', 'Watchlist'] as const
const sorts = {
  firstPool: 'Pool age',
  price: 'Price',
  change: '5m change',
  fdv: 'FDV',
  liquidity: 'Liquidity',
} as const
type Sort = keyof typeof sorts
const sortKeys = Object.keys(sorts) as Sort[]
export function Explore({ notice }: { notice: (text: string) => void }) {
  const [watch, setWatch] = useState(readWatch)
  const { listing, paused, error, busy, toggle, refresh } = useFeed(watch)
  const [now, clock] = useState(Date.now)
  const [query, search] = useState('')
  const [tab, setTab] = useState<(typeof tabs)[number]>('All tokens')
  const [sort, setSort] = useState<Sort>('firstPool')
  const [desc, reverse] = useState(true)
  const [count, show] = useState(20)
  const [selected, inspect] = useState<{ token: Token; updated: number }>()
  const view = (token: Token) => listing && inspect({ token, updated: listing.updated })
  const [info, explain] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const timer = window.setInterval(() => clock(Date.now()), 1000)
    const focus = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]'))
        return
      if (e.target instanceof HTMLElement && e.target.closest('input,select,textarea,[contenteditable]'))
        return
      e.preventDefault()
      field.current?.focus()
    }
    window.addEventListener('keydown', focus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', focus)
    }
  }, [])
  function favorite(mint: string) {
    const remove = watch.includes(mint)
    if (!remove && watch.length >= watchLimit) {
      notice('Watchlist full. Remove a token to add another.')
      return
    }
    const next = remove ? watch.filter((t) => t !== mint) : [mint, ...watch]
    setWatch(next)
    try {
      localStorage.setItem(watchKey, JSON.stringify(next))
    } catch {
      notice('Storage unavailable. The watchlist will reset when you leave.')
    }
  }
  const live = listing?.rows ?? []
  const watching = tab === 'Watchlist'
  const exact = query.trim()
  const isAddress = validMint(exact)
  const term = exact.toLowerCase()
  const matches = live.filter((t) => {
    if (watching ? !watch.includes(t.mint) : t.watchOnly) return false
    if (tab === 'Meteora' && t.platform !== venues.meteora) return false
    if (tab === 'Raydium' && t.platform !== venues.raydium) return false
    return isAddress
      ? t.mint === exact
      : [t.name, t.symbol, t.mint].some((s) => s.toLowerCase().includes(term))
  })
  const tokens = matches.sort((a, b) => {
    const x = a[sort],
      y = b[sort]
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1
    return desc ? y - x : x - y
  })
  const unavailable = watching
    ? watch.filter(
        (id) =>
          !live.some((t) => t.mint === id) && (isAddress ? id === exact : id.toLowerCase().includes(term)),
      )
    : []
  const hasResults = tokens.length + unavailable.length > 0
  const stale = error || !!(listing && now - listing.updated > 60000 && !paused)
  const updated = listing
    ? new Date(listing.updated).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : ''
  const state = paused
    ? 'Paused'
    : stale
      ? listing
        ? 'Stale'
        : 'Offline'
      : !listing
        ? 'Connecting'
        : listing.missing.length
          ? 'Partial'
          : 'Live'
  return (
    <main className="explore">
      <div className="shell home-shell">
        <div className="token-head">
          <div>
            <h1 tabIndex={-1}>
              Explore tokens<span>.</span>
            </h1>
            <p>
              New Solana launches and active Meteora pools.
              <button onClick={() => explain(true)} aria-label="About the token feed">
                <Info size={16} />
              </button>
            </p>
          </div>
          <div className="feed-controls">
            <span className={'feed-mode ' + (state === 'Live' ? 'online' : '')}>
              <i />
              {state}
            </span>
            <span className="sync-time">
              {updated ? 'Updated ' + updated : busy ? 'Fetching listings' : 'No updates yet'}
            </span>
            <button
              className="feed-button"
              onClick={toggle}
              disabled={!listing && busy}
              title={paused ? 'Resume automatic updates' : 'Pause automatic updates'}
              aria-label={paused ? 'Resume automatic updates' : 'Pause automatic updates'}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
            </button>
            <button
              className="feed-button"
              onClick={refresh}
              disabled={busy}
              title="Refresh now"
              aria-label="Refresh tokens"
            >
              <RefreshCw className={busy ? 'fetching' : ''} size={16} />
            </button>
          </div>
        </div>
        <div className="preset-bar">
          <div className="preset-tabs" role="group" aria-label="Token filters">
            {tabs.map((label) => (
              <button
                key={label}
                aria-pressed={label === tab}
                onClick={() => {
                  setTab(label)
                  show(20)
                }}
              >
                {label === 'Watchlist' ? (
                  <Star size={15} />
                ) : label === 'Meteora' ? (
                  <img src="/meteora.svg" alt="" />
                ) : label === 'Raydium' ? (
                  <img src="/raydium.png" alt="" />
                ) : null}
                {label}
                {label === 'Watchlist' && watch.length > 0 && (
                  <span aria-hidden="true">{watch.length}</span>
                )}
              </button>
            ))}
          </div>
          <div className="preset-controls">
            <div className="preset-search">
              <Search size={16} />
              <input
                placeholder="Name, symbol or mint"
                aria-label="Search tokens"
                aria-keyshortcuts="/"
                autoComplete="off"
                ref={field}
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  show(20)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') search('')
                }}
              />
              {query ? (
                <button
                  aria-label="Clear token search"
                  onClick={() => {
                    search('')
                    field.current?.focus()
                  }}
                >
                  <X size={16} />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
            </div>
            <label className="mobile-sort">
              <ArrowUpDown size={16} />
              <select
                aria-label="Sort tokens"
                value={sort + Number(desc)}
                onChange={(e) => {
                  setSort(e.target.value.slice(0, -1) as Sort)
                  reverse(e.target.value.endsWith('1'))
                }}
              >
                {sortKeys.flatMap((k) =>
                  [true, false].map((d) => (
                    <option key={k + Number(d)} value={k + Number(d)}>
                      {k === 'firstPool'
                        ? d
                          ? 'Newest first'
                          : 'Oldest first'
                        : sorts[k] + (d ? ' ↓' : ' ↑')}
                    </option>
                  )),
                )}
              </select>
            </label>
          </div>
        </div>
        {error ? (
          <div className="feed-note" role="status">
            <CircleAlert size={16} />
            {listing
              ? 'Refresh failed. Showing the last successful update.'
              : 'Couldn’t load the public feeds.'}
            <button onClick={refresh} disabled={busy}>
              Retry
            </button>
          </div>
        ) : listing?.missing.length ? (
          <div className="feed-note" role="status">
            <CircleAlert size={16} />
            Unavailable on this update · {listing.missing.join(', ')}
          </div>
        ) : null}
        {busy && !listing ? (
          <div className="scan-loading" role="status">
            Loading Solana tokens…
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} />
            ))}
          </div>
        ) : hasResults ? (
          <>
            {tokens.length > 0 && (
              <table className="token-table" aria-label="Solana tokens">
                <thead>
                  <tr>
                    <th scope="col">Token</th>
                    <th scope="col">Launchpad</th>
                    {sortKeys.map((k) => {
                      const active = k === sort
                      const descending = k === 'firstPool' ? !desc : desc
                      const Icon = active ? (descending ? ArrowDown : ArrowUp) : ArrowUpDown
                      return (
                        <th
                          key={k}
                          scope="col"
                          aria-sort={!active ? 'none' : descending ? 'descending' : 'ascending'}
                        >
                          <button
                            aria-label={sorts[k]}
                            onClick={() => {
                              setSort(k)
                              reverse(!active || !desc)
                            }}
                          >
                            {k === 'change' ? (
                              <>
                                5m<span className="change-word">change</span>
                              </>
                            ) : (
                              sorts[k]
                            )}
                            <Icon size={13} />
                          </button>
                        </th>
                      )
                    })}
                    <th scope="col">Buys / sells · 5m</th>
                    <th aria-label="Details" />
                  </tr>
                </thead>
                <tbody>
                  {tokens.slice(0, count).map((t) => {
                    const saved = watch.includes(t.mint)
                    return (
                      <tr key={t.mint}>
                        <th scope="row">
                          <div className="feed-name">
                            <button
                              className="star"
                              aria-label={'Watch ' + t.symbol}
                              aria-pressed={saved}
                              onClick={() => favorite(t.mint)}
                            >
                              <Star size={17} fill={saved ? 'currentColor' : 'none'} />
                            </button>
                            <Avatar token={t} />
                            <div className="token-identity">
                              <div>
                                <button
                                  onClick={() => view(t)}
                                  aria-label={'View ' + t.symbol + ' ' + shortMint(t.mint)}
                                >
                                  <bdi>{t.symbol}</bdi>
                                </button>
                                {t.flagged && (
                                  <span title="Flagged by Jupiter" aria-label="Flagged by Jupiter">
                                    <CircleAlert size={14} />
                                  </span>
                                )}
                                <CopyMint mint={t.mint} />
                              </div>
                              <small title={t.name + ' · ' + t.mint}>
                                <code>{shortMint(t.mint)}</code>
                                {t.name.toLowerCase() !== t.symbol.toLowerCase() && <bdi>{t.name}</bdi>}
                              </small>
                            </div>
                          </div>
                        </th>
                        <td>
                          <Venue label={t.platform} />
                        </td>
                        <td title={t.firstPool ? new Date(t.firstPool).toLocaleString() : undefined}>
                          {age(t.firstPool, now)}
                        </td>
                        <td data-label="Price">{price(t.price)}</td>
                        <td data-label="5m">
                          <Change value={t.change} />
                        </td>
                        <td data-label="FDV">{money(t.fdv)}</td>
                        <td data-label="Liquidity">{money(t.liquidity)}</td>
                        <td>
                          <Trades token={t} />
                        </td>
                        <td>
                          <button
                            className="view-mint"
                            aria-label={'Details for ' + t.mint}
                            onClick={() => view(t)}
                          >
                            <ChevronRight size={16} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            {unavailable.map((mint) => (
              <div className="absent-token" key={mint}>
                <button
                  aria-label={'Unwatch ' + mint}
                  className="star"
                  aria-pressed="true"
                  onClick={() => favorite(mint)}
                >
                  <Star fill="currentColor" size={16} />
                </button>
                <a href={'https://solscan.io/token/' + mint} rel="noreferrer" target="_blank">
                  {shortMint(mint)} <ArrowUpRight size={13} />
                </a>
                <span>No current data</span>
              </div>
            ))}
            {tokens.length > count && (
              <button className="load-more" onClick={() => show(count + 20)}>
                Show {Math.min(20, tokens.length - count)} more
              </button>
            )}
          </>
        ) : listing ? (
          <div className="empty-presets" role="status">
            {watching && !watch.length ? (
              <>
                <Star />
                <strong>No watched tokens yet</strong>Star a token to watch it on this device.
              </>
            ) : (
              <>
                <Search />
                <strong>No matches in this feed</strong>Try another symbol, mint address or filter.
              </>
            )}
            <button
              onClick={() => {
                setTab('All tokens')
                search('')
              }}
            >
              Show all tokens
            </button>
          </div>
        ) : null}
        <footer className="feed-footer">
          <span>Unverified tokens · Market data may be delayed</span>
          <button onClick={() => explain(true)}>
            Data sources <Info size={14} />
          </button>
        </footer>
      </div>
      {selected && (
        <Details
          token={selected.token}
          updated={selected.updated}
          saved={watch.includes(selected.token.mint)}
          toggle={() => favorite(selected.token.mint)}
          close={() => inspect(undefined)}
        />
      )}
      {info && (
        <Dialog title="About the feed" close={() => explain(false)}>
          <div className="guide">
            <p>
              Explore checks public Solana data about every 20 seconds while this tab is visible. It shows
              a selection of listings across Solana. Customora simulations and drafts never appear here.
            </p>
            <h3>Where the listings come from</h3>
            <p>
              Jupiter lists tokens with a recent first pool. Raydium lists new LaunchLab mints.
              GeckoTerminal adds Meteora DBC pools ranked by 24-hour trading volume. Pool age may differ
              from the mint creation date.
            </p>
            <h3>What the numbers mean</h3>
            <p>
              Prices, liquidity and fully diluted valuations (FDV) are in USD. The green and red bars
              compare the number of buys and sells over five minutes. A dash means data is unavailable.
              Jupiter supplies token metrics where available, with pool data from GeckoTerminal as a
              fallback.
            </p>
            <h3>Watchlist</h3>
            <p>
              Up to {watchLimit} addresses are saved in this browser and sent to Jupiter for quotes. Search
              only covers the current list. Listings are unverified and may be misleading.
            </p>
          </div>
        </Dialog>
      )}
    </main>
  )
}
