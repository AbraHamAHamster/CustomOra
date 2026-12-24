import { useState, useRef, useLayoutEffect, useId } from 'react'
import { ChartSpline, ChevronDown, Maximize2, Flag, ChartPie, Info } from 'lucide-react'
import {
  compact,
  format,
  small,
  pairedSol,
  DBC_MIGRATION_FEE_BPS,
  type Model,
  type Launch,
  allocation,
} from './model'

export function Tip({ text }: { text: string }) {
  return (
    <span className="tip" tabIndex={0} aria-label={text}>
      <Info size={14} />
      <span role="tooltip">{text}</span>
    </span>
  )
}

function Plot({ model, d, price, large }: { model: Model; d: Launch; price: boolean; large: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const id = useId().replace(/:/g, '')
  const [size, setSize] = useState({ w: 460, h: 250 })
  const [position, setPosition] = useState<number | null>(null)
  useLayoutEffect(() => {
    const ob = new ResizeObserver(([{ contentRect: r }]) => setSize({ w: r.width, h: r.height }))
    ob.observe(box.current!)
    return () => ob.disconnect()
  }, [])
  const { w, h } = size
  const left = price ? (w < 375 ? 63 : 80) : model.end >= 1e3 ? 47 : 35,
    right = 16
  const top = 21,
    bottom = h - 29
  const width = Math.max(10, w - left - right)
  const available = 100 - d.lock
  const x = (sold: number) => left + (width * sold) / available
  const unit = price ? d.supply : 1
  const max = model.end / unit
  const factor = 10 ** Math.floor(Math.log10(max / 4))
  const step = (Math.ceil((max / 4 / factor) * 2 - 1e-7) / 2) * factor
  const y = (fdv: number) => bottom - (fdv / unit / (4 * step)) * (bottom - top)
  const endX = x(model.sale),
    endY = y(model.end)
  const path = Array.from({ length: 181 }, (_, i) => {
    const sold = (model.sale * i) / 180
    return (i ? 'L' : 'M') + x(sold).toFixed(2) + ' ' + y(model.fdv(sold)).toFixed(2)
  }).join(' ')
  const area = path + 'V' + bottom + 'H' + left + 'Z'
  const reading = position === null ? null : model.sale * position
  const formatValue = (n: number) => (price ? small(n) : format(n))
  return (
    <div
      className="plot"
      ref={box}
      role="slider"
      aria-label="Inspect price by supply sold"
      tabIndex={0}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round((position ?? 1) * 100)}
      aria-valuetext={
        format(reading ?? model.sale) +
        '% sold, ' +
        formatValue(model.fdv(reading ?? model.sale) / unit) +
        ' SOL'
      }
      onPointerMove={(e) =>
        setPosition(
          Math.min(
            1,
            Math.max(0, (e.clientX - e.currentTarget.getBoundingClientRect().left - left) / (endX - left)),
          ),
        )
      }
      onPointerLeave={() => setPosition(null)}
      onBlur={() => setPosition(null)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setPosition(null)
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          setPosition(
            Math.min(1, Math.max(0, (position ?? 1) + (e.key === 'ArrowRight' ? 0.025 : -0.025))),
          )
        }
      }}
    >
      <svg width={w} height={h} aria-hidden="true">
        <defs>
          <linearGradient id={id + 'area'} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ff8b46" stopOpacity=".37" />
            <stop offset="100%" stopColor="#ff8b46" stopOpacity=".035" />
          </linearGradient>
          <pattern id={id + 'dots'} width="6" height="6" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r=".72" fill="#ff8b46" opacity=".25" />
          </pattern>
          <pattern
            id={id + 'stripe'}
            width="8"
            height="8"
            patternTransform="rotate(35)"
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 0 V8" stroke="#aaa6b1" strokeWidth="1" opacity=".13" />
          </pattern>
        </defs>
        {Array.from({ length: 5 }, (_, i) => {
          const v = step * i
          const Y = bottom - (i * (bottom - top)) / 4
          return (
            <g key={i}>
              <line
                x1={left}
                y1={Y}
                x2={w - right}
                y2={Y}
                className="gridline"
                strokeDasharray={i ? '3 4' : '0'}
              />
              <text y={Y + 4} x={left - 10} textAnchor="end">
                {price ? small(v) : compact(v)}
              </text>
            </g>
          )
        })}
        {[0, 20, 40, 60, 80, 100].map((p) => {
          const X = x((p * available) / 100)
          return (
            <g key={p}>
              <line
                x1={X}
                y1={top}
                x2={X}
                y2={bottom}
                className="gridline vertical"
                strokeDasharray="3 4"
              />
              <text x={X} y={bottom + 21} textAnchor="middle">
                {format((p * available) / 100, 1)}%
              </text>
            </g>
          )
        })}
        <rect
          x={endX}
          y={top}
          width={Math.max(0, w - right - endX)}
          height={bottom - top}
          fill={'url(#' + id + 'stripe)'}
        />
        <path d={area} fill={'url(#' + id + 'area)'} />
        <path d={area} fill={'url(#' + id + 'dots)'} />
        <path
          d={path}
          stroke="#ff8b46"
          strokeWidth={large ? 3.5 : 2.7}
          fill="none"
          strokeLinecap="round"
          className="curve-line"
        />
        <path
          d={'M' + endX + ' ' + endY + ' V' + bottom}
          stroke="#ff8b46"
          strokeWidth="1.3"
          strokeDasharray="4 4"
          opacity=".85"
        />
        <circle cx={endX} cy={endY} r="11" fill="#ff8b46" opacity=".17" className="beacon" />
        <circle cx={endX} cy={endY} r="5.3" fill="#ff8b46" stroke="#ffe0c6" strokeWidth="1.6" />
        {reading !== null && (
          <g>
            <path
              d={'M' + x(reading) + ' ' + top + ' V' + bottom}
              stroke="#dfdde4"
              opacity=".6"
              strokeDasharray="3 3"
            />
            <circle
              cx={x(reading)}
              cy={y(model.fdv(reading))}
              r="5"
              stroke="#fff"
              strokeWidth="2"
              fill="#ff8b46"
            />
          </g>
        )}
      </svg>
      {reading === null ? (
        <span className="flag" style={{ top: endY, left: endX - 17 }}>
          <Flag size={12} fill="currentColor" />
          Migration
        </span>
      ) : (
        <div
          className="reading"
          style={{
            left: Math.max(4, Math.min(w - 160, x(reading) + (x(reading) > w * 0.55 ? -166 : 15))),
            top: Math.max(0, Math.min(bottom - 82, y(model.fdv(reading)) - 56)),
          }}
        >
          <strong>{formatValue(model.fdv(reading) / unit)} SOL</strong>
          <span>{format(reading)}% sold</span>
          <span>{format(model.reserve(reading))} SOL raised</span>
        </div>
      )}
    </div>
  )
}

export function Preview({
  model,
  d,
  expand,
  large = false,
  initialPrice = false,
}: {
  model: Model | null
  d: Launch
  expand?: () => void
  large?: boolean
  initialPrice?: boolean
}) {
  const [price, setPrice] = useState(initialPrice)
  return (
    <section className={'panel preview' + (large ? ' large' : '')}>
      <div className="panel-head">
        <h2>
          <ChartSpline />
          Curve preview
        </h2>
        <div className="row">
          <span className="model-tag">
            <i />
            Simulated
          </span>
          {!large && (
            <button className="icon-button" onClick={expand} aria-label="Expand chart">
              <Maximize2 size={16} />
            </button>
          )}
        </div>
      </div>
      <div className="plot-wrap">
        <div className="axis-menu">
          <select
            aria-label="Chart metric"
            value={price ? 'price' : 'fdv'}
            onChange={(e) => setPrice(e.target.value === 'price')}
          >
            <option value="fdv">FDV (SOL)</option>
            <option value="price">Price (SOL)</option>
          </select>
          <ChevronDown size={14} />
        </div>
        {model ? (
          <Plot d={d} model={model} price={price} large={large} />
        ) : (
          <div className="plot empty">Set valid values to preview the curve.</div>
        )}
        <div className="xlabel">Supply sold</div>
      </div>
      <div className="metrics">
        <div>
          <span>
            Initial {price ? 'price' : 'FDV'}{' '}
            <Tip
              text={
                price
                  ? 'Theoretical price of the first fraction of a token.'
                  : 'Fully diluted valuation is the spot price times the total supply.'
              }
            />
          </span>
          <strong>
            {model ? (price ? small(model.start / d.supply) : format(model.start)) : '—'}{' '}
            <small>SOL</small>
          </strong>
        </div>
        <div>
          <span>Migration {price ? 'price' : 'FDV'}</span>
          <strong>
            {model ? (price ? small(model.end / d.supply) : format(model.end)) : '—'} <small>SOL</small>
          </strong>
        </div>
        <div>
          <span>
            Pool reserve{' '}
            <Tip
              text={
                d.protocol === 'meteora'
                  ? `Estimated paired SOL after Meteora’s ${DBC_MIGRATION_FEE_BPS / 100}% migration fee${d.taxBps ? ' and transfer tax' : ''}. The protocol receives any excess. Rounding can affect the final amount.`
                  : 'Estimated paired SOL after the Raydium migration fee. Rounding can affect the final amount.'
              }
            />
          </span>
          <strong>
            {model ? format(pairedSol(d, model), 3) : '—'} <small>SOL</small>
          </strong>
        </div>
      </div>
    </section>
  )
}

export function Allocation({ d }: { d: Launch }) {
  const { sale, pool, locked } = allocation(d)
  const parts = [
    { label: 'Bonding curve', value: sale, color: 'var(--accent)' },
    {
      label: d.protocol === 'meteora' ? 'Pool before fees' : 'Liquidity pool',
      value: pool,
      color: 'var(--sand)',
    },
    { label: 'Vested tokens', value: locked, color: '#8f8b97' },
  ].filter((p) => p.value)
  return (
    <section className="panel allocation">
      <div className="panel-head">
        <h2>
          <ChartPie />
          Supply allocation
        </h2>
        <span className="total">
          {compact(d.supply)} {d.symbol || 'tokens'}
        </span>
      </div>
      <div className="bar">
        {parts.map((p) => (
          <div key={p.label} style={{ width: p.value + '%', background: p.color }} />
        ))}
      </div>
      {parts.map((p) => (
        <div key={p.label} className="legend">
          <i style={{ background: p.color }} />
          {p.label}
          <span title={format((p.value * d.supply) / 100, 4)}>{compact((p.value * d.supply) / 100)}</span>
          <strong>{format(p.value)}%</strong>
        </div>
      ))}
    </section>
  )
}
