import { useEffect, useLayoutEffect, useState, useId, useRef } from 'react'
import { ChartCandlestick, ChartSpline, Expand, Shrink } from 'lucide-react'
import { addObservation, periods, type Candle, type Period, type Snapshot } from './marketData'
import { curve, initial, small } from './model'

const time = (n: number, long = false) =>
  new Date(n).toLocaleString('en-GB', {
    ...(long ? { day: '2-digit', month: 'short' as const } : {}),
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
const value = (n: number) =>
  n !== 0 && (Math.abs(n) < 0.00001 || Math.abs(n) >= 1e6)
    ? n.toExponential(3)
    : n.toLocaleString('en-US', { maximumSignificantDigits: 4, maximumFractionDigits: 12 })
function useArea() {
  const ref = useRef<HTMLDivElement>(null),
    [area, size] = useState({ w: 600, h: 330 })
  useLayoutEffect(() => {
    const obs = new ResizeObserver(([{ contentRect: r }]) =>
      size({ w: Math.max(200, r.width), h: Math.max(180, r.height) }),
    )
    obs.observe(ref.current!)
    return () => obs.disconnect()
  }, [])
  return { ...area, ref }
}
function Candles({ bars, period }: { bars: Candle[]; period: Period }) {
  const { ref, w, h } = useArea()
  const [index, hover] = useState<number | null>(null)
  const right = w - (w < 420 ? 66 : 78),
    bottom = h - 28,
    height = bottom * 0.79
  const shown = bars.slice(-Math.floor(right / (w < 420 ? 5.4 : 7)))
  const high = Math.max(...shown.map((c) => c.high)),
    low = Math.min(...shown.map((c) => c.low)),
    span = Math.max(high - low, high * 0.01)
  const max = high + (high === low ? 0.5 : 0.075) * span,
    min = Math.max(low - (high === low ? 0.5 : 0.075) * span, 0)
  const n = shown.length,
    step = right / Math.max(n, 12),
    x = (i: number) => step * (i + 0.5),
    y = (p: number) => ((max - p) / (max - min)) * height + 4
  const vol = Math.max(1, ...shown.map((c) => c.volume ?? 0))
  const pos = Math.min(index ?? n - 1, n - 1),
    point = shown[pos]
  const up = point.close >= point.open ? 'mint-up' : 'mint-down'
  const ticks = w < 470 ? 3 : 6
  const label =
    'Candle ' +
    time(point.time, true) +
    ', open ' +
    value(point.open) +
    ', high ' +
    value(point.high) +
    ', low ' +
    value(point.low) +
    ', close ' +
    value(point.close)
  return (
    <>
      <div className="mk-ohlc">
        <time>{time(point.time, true)}</time>
        {['O', 'H', 'L', 'C'].map((k, i) => (
          <span key={k}>
            {k} <b className={up}>{value([point.open, point.high, point.low, point.close][i])}</b>
          </span>
        ))}
        {point.volume === null ? (
          <span>Sampled · SOL</span>
        ) : (
          <span>
            Vol <b>${value(point.volume)}</b>
          </span>
        )}
      </div>
      <div
        className="mk-canvas"
        ref={ref}
        role="slider"
        aria-label="Inspect candles"
        aria-valuetext={label}
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={pos + 1}
        tabIndex={0}
        onPointerMove={(e) =>
          hover(
            Math.max(
              0,
              Math.min(
                n - 1,
                Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / step),
              ),
            ),
          )
        }
        onPointerLeave={() => hover(null)}
        onBlur={() => hover(null)}
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
          e.preventDefault()
          hover(
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? n - 1
                : Math.min(n - 1, Math.max(0, pos + (e.key === 'ArrowLeft' ? -1 : 1))),
          )
        }}
      >
        <svg width="100%" height="100%" viewBox={'0 0 ' + w + ' ' + h} aria-hidden="true">
          {Array.from({ length: 5 }, (_, i) => {
            const p = max - ((max - min) * i) / 4
            return (
              <g key={i}>
                <line className="mk-grid" x2={right} y1={y(p)} y2={y(p)} />
                <text x={right + 7} y={y(p) + 4}>
                  {value(p)}
                </text>
              </g>
            )
          })}
          {shown.map((c, i) => {
            const isUp = c.close >= c.open,
              body = step * 0.72,
              bh = (bottom * 0.155 * (c.volume ?? 0)) / vol
            const mark = i % Math.max(1, Math.ceil(n / ticks)) === 0
            return (
              <g key={c.time} className={isUp ? 'mint-up' : 'mint-down'}>
                {mark && (
                  <>
                    <line x1={x(i)} x2={x(i)} y2={bottom} className="mk-grid" />
                    <text x={Math.max(x(i), 16)} y={bottom + 20} textAnchor="middle">
                      {period === '1h' && n > 24
                        ? new Date(c.time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
                        : time(c.time)}
                    </text>
                  </>
                )}
                <line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} stroke="currentColor" />
                <rect
                  x={x(i) - body / 2}
                  y={y(Math.max(c.open, c.close))}
                  width={body}
                  height={Math.max(1.4, Math.abs(y(c.close) - y(c.open)))}
                  rx=".6"
                  fill="currentColor"
                />
                <rect
                  x={x(i) - body / 2}
                  y={bottom - bh}
                  width={body}
                  height={bh}
                  fill="currentColor"
                  opacity=".37"
                />
              </g>
            )
          })}
          <g className={up}>
            <line
              y1={y(point.close)}
              y2={y(point.close)}
              x2={right}
              stroke="currentColor"
              strokeDasharray="3 4"
              opacity=".65"
            />
            <rect
              x={right}
              y={y(point.close) - 9}
              width={w - right}
              height="19"
              rx="3"
              fill="currentColor"
            />
            <text
              x={right + (w - right) / 2}
              y={y(point.close) + 4}
              textAnchor="middle"
              className="mk-value"
            >
              {value(point.close)}
            </text>
          </g>
          {index != null && (
            <line
              stroke="#ddddee"
              x1={x(pos)}
              x2={x(pos)}
              y2={bottom}
              strokeDasharray="3 4"
              opacity=".6"
            />
          )}
        </svg>
      </div>
    </>
  )
}

function CurveView({ data }: { data: Snapshot }) {
  const { ref, w, h } = useArea(),
    id = useId().replace(/:/g, '')
  const { profile, token, chain } = data
  const model = curve({ ...initial, ...profile, protocol: token.protocol, supply: token.supply })
  if (!model) return <p className="mk-empty">Curve unavailable.</p>
  const right = w - 89,
    bottom = h - 30
  const y = (v: number) => bottom - ((bottom - 16) * (v - model.start)) / (model.end - model.start)
  // Sample the configured price function by supply sold. Map live SOL back to the curve.
  const points = Array.from({ length: 181 }, (_, i) => {
    const sale = (model.sale * i) / 180
    return { x: (right * i) / 180, y: y(model.fdv(sale)), reserve: model.reserve(sale) }
  })
  const path = points.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join(' ')
  const active = chain && (points.find((p) => p.reserve >= chain.raised) ?? points[180])
  return (
    <>
      <div className="mk-ohlc">Modeled price in SOL · Share of total supply sold</div>
      <div className="mk-canvas" ref={ref}>
        <svg
          width="100%"
          height="100%"
          viewBox={'0 0 ' + w + ' ' + h}
          role="img"
          aria-label={'Bonding curve up to ' + model.sale + '% of supply sold'}
        >
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#ff8846" stopOpacity=".38" />
              <stop offset="1" stopColor="#ff8846" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map((i) => (
            <g key={i}>
              <line
                className="mk-grid"
                x2={right}
                y1={bottom - i * (bottom - 16)}
                y2={bottom - i * (bottom - 16)}
              />
              <text x={right + 7} y={bottom - i * (bottom - 16) + 4}>
                {small((model.start + (model.end - model.start) * i) / token.supply)}
              </text>
              <text y={bottom + 20} x={Math.max(9, right * i)} textAnchor="middle">
                {+(i * model.sale).toFixed(2)}%
              </text>
            </g>
          ))}
          <path d={path + 'V' + bottom + 'H0Z'} fill={'url(#' + id + ')'} />
          <path d={path} stroke="var(--accent)" strokeWidth="2.5" fill="none" />
          {active && (
            <g>
              <line
                x1={active.x}
                x2={active.x}
                y1={active.y}
                y2={bottom}
                strokeDasharray="3 3"
                stroke="var(--accent)"
              />
              <circle
                cx={active.x}
                cy={active.y}
                r="6"
                fill="var(--accent)"
                stroke="#15151f"
                strokeWidth="2"
              />
              <text
                x={Math.max(52, Math.min(right - 44, active.x))}
                y={active.y < 38 ? active.y + 23 : active.y - 13}
                textAnchor="middle"
                className="mk-reserve"
              >
                {small(chain.raised)} SOL
              </text>
            </g>
          )}
        </svg>
      </div>
    </>
  )
}

export function MarketChart({
  data,
  period,
  select,
  bars,
  loading,
  demo,
}: {
  data: Snapshot
  period: Period
  select: (p: Period) => void
  bars: Candle[] | null
  loading: boolean
  demo: boolean
}) {
  const [mode, setMode] = useState<'price' | 'curve'>('price')
  const [expanded, expand] = useState(false)
  const [observed, keep] = useState<Record<Period, Candle[]>>({ '1m': [], '5m': [], '15m': [], '1h': [] })
  const pool = data.chain
  useEffect(() => {
    if (demo || pool?.status !== 'active') return
    keep((previous) => {
      const next = { ...previous }
      for (const p of Object.keys(periods) as Period[])
        next[p] = addObservation(previous[p], p, pool.observed, pool.priceSol)
      return next
    })
  }, [demo, pool])
  const samples =
    !demo && !loading && !bars?.length && pool?.status === 'active' && observed[period].length > 0
  const visible = samples ? observed[period] : bars
  return (
    <section className={'mk-panel mk-chart' + (expanded ? ' tall' : '')} aria-label="Market chart">
      <div className="mk-chart-head">
        <div className="mk-tabs">
          <button aria-pressed={mode === 'price'} onClick={() => setMode('price')}>
            <ChartCandlestick size={16} />
            Price
          </button>
          <button aria-pressed={mode === 'curve'} onClick={() => setMode('curve')}>
            <ChartSpline size={16} />
            Curve
          </button>
        </div>
        <div className="mk-intervals">
          {mode === 'price' &&
            (Object.keys(periods) as Period[]).map((p) => (
              <button key={p} aria-pressed={period === p} onClick={() => select(p)}>
                {p}
              </button>
            ))}
          <button
            aria-label={expanded ? 'Shrink chart' : 'Expand chart'}
            onClick={() => expand(!expanded)}
          >
            {expanded ? <Shrink size={15} /> : <Expand size={15} />}
          </button>
        </div>
      </div>
      {mode === 'curve' ? (
        <CurveView data={data} />
      ) : visible?.length ? (
        <Candles key={period + (samples ? 'sol' : 'usd')} bars={visible} period={period} />
      ) : (
        <div className="mk-empty" role="status">
          <ChartCandlestick size={28} />
          <b>
            {loading
              ? 'Checking price history…'
              : bars
                ? 'No indexed candles yet'
                : 'Price history unavailable'}
          </b>
          {!loading && <button onClick={() => setMode('curve')}>View the launch curve</button>}
        </div>
      )}
      <div className="mk-footnote">
        {mode === 'curve' ? (
          'Launch model · The marker tracks the SOL reserve.'
        ) : demo ? (
          'Illustrative candles · USD'
        ) : samples ? (
          'SOL · Pool samples collected while this page is open. Indexed trade history is unavailable.'
        ) : !data.chain ? (
          'Waiting for a verified pool'
        ) : (
          <>
            USD ·{' '}
            <a
              href={'https://www.geckoterminal.com/solana/pools/' + data.chain?.marketPool}
              target="_blank"
              rel="noreferrer"
            >
              GeckoTerminal
            </a>{' '}
            · Traded intervals only
          </>
        )}
      </div>
    </section>
  )
}
