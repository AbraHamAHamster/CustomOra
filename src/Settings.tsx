import { useState, type CSSProperties } from 'react'
import {
  ChevronDown,
  ImagePlus,
  Plus,
  Minus,
  SlidersHorizontal,
  RotateCcw,
  Settings2,
  AlertTriangle,
  X,
  LockKeyhole,
  Puzzle,
} from 'lucide-react'
import { Solana, TinyGraph } from './art'
import { Tip } from './Chart'
import {
  buyQuote,
  MAX_TAX_BPS,
  transferTax,
  isStandard,
  standard,
  sol,
  type Model,
  format,
  presets,
  protocols,
  type Launch,
  type Protocol,
  type Shape,
  allocation,
} from './model'

const taxPresets = Array.from({ length: MAX_TAX_BPS / 50 + 1 }, (_, i) => i * 50)

function Range({
  label,
  min,
  max,
  value,
  onChange,
}: {
  label: string
  min: number
  max: number
  value: number
  onChange: (v: number) => void
}) {
  return (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(+e.target.value)}
      style={{ '--filled': ((value - min) * 100) / (max - min) + '%' } as CSSProperties}
    />
  )
}

function LogoInput({ image, change }: { image: string; change: (url: string) => void }) {
  const [error, setError] = useState('')
  async function upload(file: File) {
    setError('')
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setError('Choose a PNG, JPEG or WebP under 2 MB.')
      return
    }
    try {
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const size = Math.min(512, bitmap.height, bitmap.width)
      canvas.height = canvas.width = size
      const side = Math.min(bitmap.height, bitmap.width)
      canvas
        .getContext('2d')!
        .drawImage(
          bitmap,
          (bitmap.width - side) / 2,
          (bitmap.height - side) / 2,
          side,
          side,
          0,
          0,
          size,
          size,
        )
      bitmap.close()
      change(canvas.toDataURL('image/webp', 0.9))
    } catch {
      setError('This image could not be read.')
    }
  }
  return (
    <>
      <div className="logo-input">
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (e.dataTransfer.files[0]) void upload(e.dataTransfer.files[0])
          }}
        >
          <input
            aria-label="Upload token logo"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              if (e.target.files?.[0]) void upload(e.target.files[0])
              e.target.value = ''
            }}
          />
          {image ? (
            <img src={image} alt="Token logo" />
          ) : (
            <>
              <ImagePlus size={21} />
              <span>Add logo</span>
            </>
          )}
        </label>
        {image && (
          <button className="remove" aria-label="Remove logo" onClick={() => change('')}>
            <X size={13} />
          </button>
        )}
      </div>
      {error && <small className="error">{error}</small>}
    </>
  )
}

type Props = {
  d: Launch
  model: Model | null
  update: (patch: Partial<Launch>) => void
  reset: () => void
  errors: string[]
  feed: string
}
export function Settings({ d, model, update, reset, errors, feed }: Props) {
  const [extras, setExtras] = useState(!!(d.website || d.description || d.twitter || d.telegram))
  const [advanced, setAdvanced] = useState(!!d.hook)
  const [editing, setEditing] = useState(false)
  const [threshold, setThreshold] = useState('')
  const [hookEnabled, setHookEnabled] = useState(!!d.hook)
  const ray = d.protocol === 'raydium'
  const bps =
    Number.isInteger(d.taxBps) && (d.taxBps ?? 0) > 0 && (d.taxBps ?? 0) <= MAX_TAX_BPS ? d.taxBps! : 0
  const taxDisabled = ray || !!d.lock || hookEnabled
  // Preserve the exact rate when the slider or a saved draft is between presets.
  const taxOptions = taxPresets.includes(bps) ? taxPresets : [...taxPresets, bps].sort((a, b) => a - b)
  const quote = model ? buyQuote(d, model) : null
  const choose = (protocol: Protocol) => {
    if (d.protocol === protocol) return
    setHookEnabled(false)
    update({ protocol, hook: '', bend: 0, taxBps: 0 })
  }
  function setTarget(value: number) {
    update({ target: Math.min(250, Math.max(30, value)) })
  }
  return (
    <section className="panel config">
      <div className="panel-head">
        <h2>
          <SlidersHorizontal />
          Launch settings
        </h2>
        <button className="reset" onClick={reset}>
          <RotateCcw size={14} />
          Reset
        </button>
      </div>
      <div className="fields">
        <div>
          <div className="label">Launchpad</div>
          <div className="protocols">
            {(['meteora', 'raydium'] as const).map((p) => (
              <button key={p} aria-pressed={p === d.protocol} onClick={() => choose(p)}>
                <img alt="" src={p === 'meteora' ? '/meteora.svg' : '/raydium.png'} />
                {protocols[p]}
                <i className="radio" />
              </button>
            ))}
          </div>
          {ray && <div className="subtext">{feed}</div>}
        </div>
        <div className="identity">
          <LogoInput image={d.image} change={(image) => update({ image })} />
          <label>
            Token name
            <input
              type="text"
              autoComplete="off"
              placeholder="e.g. Solana"
              value={d.name}
              maxLength={32}
              onChange={(e) => update({ name: e.target.value })}
            />
          </label>
          <label>
            Symbol
            <span className="prefix">
              <b aria-hidden="true">$</b>
              <input
                aria-label="Symbol"
                type="text"
                autoComplete="off"
                placeholder="SOL"
                value={d.symbol}
                maxLength={10}
                onChange={(e) =>
                  update({ symbol: e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })
                }
              />
            </span>
          </label>
        </div>
        <button className="add" aria-expanded={extras} onClick={() => setExtras(!extras)}>
          {extras ? <Minus /> : <Plus />}Description &amp; links
        </button>
        {extras && (
          <div className="extra reveal">
            <label>
              Description
              <textarea
                placeholder="What is your token about?"
                value={d.description}
                maxLength={500}
                onChange={(e) => update({ description: e.target.value })}
              />
            </label>
            <label>
              Website
              <input
                type="url"
                placeholder="https://"
                value={d.website}
                maxLength={200}
                onChange={(e) => update({ website: e.target.value.trim() })}
              />
            </label>
            <label>
              X profile
              <input
                type="url"
                placeholder="https://x.com/username"
                value={d.twitter ?? ''}
                maxLength={60}
                onChange={(e) => update({ twitter: e.target.value.trim() })}
              />
            </label>
            <label>
              Telegram
              <input
                type="url"
                placeholder="https://t.me/channel"
                value={d.telegram ?? ''}
                maxLength={60}
                onChange={(e) => update({ telegram: e.target.value.trim() })}
              />
            </label>
          </div>
        )}
        <div>
          <div className="label">
            <label htmlFor="supply">Total supply</label>
            <Tip text="Whole tokens, divisible to six decimal places. Supply changes the price per token, not the amount of SOL raised." />
          </div>
          <div className="supply-field input-style">
            <input
              id="supply"
              inputMode="numeric"
              autoComplete="off"
              placeholder="Enter supply"
              value={d.supply ? (editing ? String(d.supply) : format(d.supply)) : ''}
              onFocus={() => setEditing(true)}
              onBlur={() => setEditing(false)}
              onChange={(e) => {
                const value = e.target.value.replace(/[ ,]/g, '')
                if (/^\d{0,13}$/.test(value)) update({ supply: Number(value) })
              }}
            />
            {(
              [
                ['100', 100],
                ['1M', 1e6],
                ['1B', 1e9],
              ] as const
            ).map(([title, n]) => (
              <button key={title} aria-pressed={d.supply === n} onClick={() => update({ supply: n })}>
                {title}
              </button>
            ))}
          </div>
        </div>
        <hr />
        <div>
          <div className="between curve-heading">
            <div className="label inline">
              Bonding curve
              <Tip text="Steeper constant-product curves sell more of the unlocked supply and reserve fewer tokens for the pool." />
            </div>
            <button
              onClick={() => {
                update(standard)
                setHookEnabled(false)
                setThreshold('')
              }}
              className="preset"
              aria-pressed={isStandard(d)}
              title="80% sale, 20% liquidity, 80 SOL target, no vesting, transfer tax or hook"
            >
              {isStandard(d) ? '✓ Standard' : 'Use standard'}
            </button>
          </div>
          <div className="shapes">
            {(['Gentle', 'Balanced', 'Steep', 'Custom'] as Shape[]).map((shape) => (
              <button
                key={shape}
                aria-pressed={shape === d.shape}
                onClick={() =>
                  update({
                    shape,
                    bend: shape === 'Custom' ? d.bend : 0,
                    sell: shape === 'Custom' ? d.sell : presets[shape],
                  })
                }
              >
                <TinyGraph type={shape} />
                {shape}
              </button>
            ))}
          </div>
          {d.shape === 'Custom' && (
            <div className="inset reveal">
              <div className="between">
                <span>Sale share of unlocked supply</span>
                <strong>{d.sell}%</strong>
              </div>
              <Range
                label="Sale share"
                min={60}
                max={85}
                value={d.sell}
                onChange={(sell) => update({ sell })}
              />
              <div className="between hints">
                <span>Flatter · 60%</span>
                <span>Steeper · 85%</span>
              </div>
              {!ray && (
                <div className="bend">
                  <div className="between">
                    <span>
                      Early pricing{' '}
                      <Tip text="Two price ranges meet halfway through the sale. Adjust the starting price without changing the migration target." />
                    </span>
                    <strong>{d.bend === 0 ? 'Standard' : 'Two segments'}</strong>
                  </div>
                  <Range
                    label="Early pricing"
                    min={-50}
                    max={50}
                    value={d.bend}
                    onChange={(bend) => update({ bend })}
                  />
                  <div className="between hints">
                    <span>Lower</span>
                    <button onClick={() => update({ bend: 0 })}>Center</button>
                    <span>Higher</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        <div>
          <div className="between">
            <div className="label inline">
              <label htmlFor="target">Migration threshold</label>
              <Tip text="Net SOL the curve needs before migration. More SOL sets a higher target and requires more demand." />
            </div>
            <div className="target-box input-style">
              <Solana />
              <input
                id="target"
                inputMode="numeric"
                value={threshold || threshold === '0' ? (threshold === '0' ? '' : threshold) : d.target}
                onChange={(e) => {
                  const val = e.target.value
                  if (!/^\d{0,3}$/.test(val)) return
                  setThreshold(val || '0')
                  if (+val >= 30 && +val <= 250) setTarget(+val)
                }}
                onBlur={() => {
                  if (threshold && +threshold) setTarget(+threshold)
                  setThreshold('')
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />
              SOL
            </div>
          </div>
          <Range
            label="Migration threshold in SOL"
            min={30}
            max={250}
            value={d.target}
            onChange={setTarget}
          />
          <div className="between hints">
            <span>30 SOL</span>
            <span>250 SOL</span>
          </div>
        </div>
        <div className="buy">
          <div className="between">
            <div className="label inline">
              <label htmlFor="buy">Creator buy</label>
              <Tip text="Optional first purchase. Limited to 5% of unlocked supply and a 20% rise in spot price, before fees." />
            </div>
            <div className="input-style buy-box">
              <input
                id="buy"
                inputMode="decimal"
                placeholder="0.00"
                value={d.buy}
                onChange={(e) => update({ buy: e.target.value.slice(0, 18) })}
              />
              SOL
              <button
                disabled={!quote}
                onClick={() =>
                  quote && update({ buy: sol(quote.cap).replace(/0+$/, '').replace(/[.]$/, '') })
                }
              >
                Max
              </button>
            </div>
          </div>
          {quote && (
            <div className="subtext">
              {quote.input !== null && quote.input > 0n && quote.input <= quote.cap ? (
                <span>
                  {bps ? (
                    <>
                      Up to{' '}
                      {format(
                        quote.tokens -
                          Number(transferTax(BigInt(Math.floor(quote.tokens * 1e6)), bps)) / 1e6,
                        6,
                      )}{' '}
                      tokens after tax, before trading fees ·{' '}
                    </>
                  ) : (
                    <>
                      Up to {format(quote.tokens, 6)} tokens · {format(quote.pct, 3)}% of supply ·{' '}
                    </>
                  )}
                  +{format(quote.impact)}% spot price before fees
                </span>
              ) : (
                'Optional · ' +
                format(Math.floor(Number(quote.cap) / 1e5) / 1e4, 4) +
                ' SOL max (rounded down)'
              )}
            </div>
          )}
        </div>
        <div className="transfer-tax">
          <div className="between">
            <label htmlFor="tax" className="label inline">
              Transfer tax
              <Tip text="Fixed for the life of the token. The creator can collect withheld tokens from recipient accounts. Token-2022 rounds up to the smallest token unit. Trading fees are separate." />
            </label>
            {ray ? (
              <button type="button" onClick={() => choose('meteora')}>
                Use Meteora ↗
              </button>
            ) : (
              <div className="tax-preset">
                <select
                  aria-label="Transfer tax preset"
                  aria-describedby="tax-note"
                  value={bps}
                  disabled={taxDisabled}
                  onChange={(e) => update({ taxBps: Number(e.currentTarget.value) })}
                >
                  {taxOptions.map((rate) => (
                    <option key={rate} value={rate}>
                      {rate / 100}%
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} aria-hidden="true" />
              </div>
            )}
          </div>
          <input
            type="range"
            id="tax"
            aria-label="Transfer tax"
            aria-valuetext={bps / 100 + '%'}
            aria-describedby="tax-note"
            min={0}
            max={MAX_TAX_BPS / 100}
            step={0.01}
            value={bps / 100}
            disabled={taxDisabled}
            onChange={(e) => update({ taxBps: Math.round(e.target.valueAsNumber * 100) })}
            style={{ '--filled': (bps * 100) / MAX_TAX_BPS + '%' } as CSSProperties}
          />
          <div className="between hints">
            <span>0% · Off</span>
            <span>{MAX_TAX_BPS / 100}% max</span>
          </div>
          {bps > 0 && (
            <div className="tax-split" aria-live="polite">
              <span>100 sent</span>
              <span>→</span>
              <span>{format(100 - bps / 100, 2)} received</span>
              <span>+ {bps / 100} withheld</span>
            </div>
          )}
          <div className="subtext" id="tax-note">
            {ray
              ? 'LaunchLab stays at 0% because its platform controls the fee authority.'
              : taxDisabled
                ? 'Turn off low float and custom hooks to enable transfer tax.'
                : bps
                  ? 'Fixed forever on buys, sells and transfers, including after migration. The creator can collect withheld tokens. Tax reduces pool liquidity and disables low float and hooks.'
                  : 'Optional creator tax on buys, sells and wallet transfers. The rate is permanent.'}
          </div>
        </div>
        <div className="float">
          <div className="between">
            <div className="label inline">
              Low float mode
              <Tip text="Vest part of the supply after migration. Reducing float can amplify price swings." />
            </div>
            <button
              role="switch"
              aria-label="Low float mode"
              aria-checked={d.lock > 0}
              disabled={bps > 0 && !d.lock}
              className="switch"
              onClick={() => update({ lock: d.lock ? 0 : ray ? 25 : 70 })}
            >
              <i />
            </button>
          </div>
          {d.lock > 0 && (
            <div className="inset reveal">
              <div className="between">
                <span>
                  <LockKeyhole size={14} /> Vested supply
                </span>
                <strong>{d.lock}%</strong>
              </div>
              <Range
                label="Vested percentage"
                min={5}
                max={70}
                value={d.lock}
                onChange={(lock) => update({ lock })}
              />
              <div className="subtext">
                {format(allocation(d).sale)}% of supply for sale. Vesting starts 30 days after migration
                and runs for 360 days{ray ? ' continuously.' : ' in 12 installments.'}
              </div>
            </div>
          )}
        </div>
        <hr />
        <div>
          <button className="advanced" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
            <Settings2 size={17} />
            Advanced settings
            <ChevronDown size={17} />
          </button>
          {advanced && (
            <div className="inset reveal advanced-body">
              <div className="between">
                <span>
                  Mint address ending · <strong>ora</strong>
                </span>
                <button
                  role="switch"
                  aria-label="Vanity address ending"
                  aria-checked={!!d.suffix}
                  className="switch"
                  onClick={() => update({ suffix: d.suffix ? '' : 'ora' })}
                >
                  <i />
                </button>
              </div>
              <div className="subtext">
                Finding an ora address takes extra time. Turn this off for a random mint. Solana excludes
                uppercase O.
              </div>
              <div className="between">
                <span>
                  <Puzzle size={14} /> Custom transfer hook
                </span>
                {!ray && (
                  <button
                    role="switch"
                    aria-label="Custom transfer hook"
                    aria-checked={hookEnabled}
                    disabled={bps > 0 && !hookEnabled}
                    className="switch"
                    onClick={() => {
                      if (hookEnabled) update({ hook: '' })
                      setHookEnabled(!hookEnabled)
                    }}
                  >
                    <i />
                  </button>
                )}
              </div>
              {ray ? (
                <div className="subtext">
                  Transfer hooks are available on the Meteora Token-2022 route only.
                </div>
              ) : hookEnabled ? (
                <>
                  <label>
                    Hook program ID
                    <input
                      type="text"
                      placeholder="Solana program address"
                      value={d.hook}
                      onChange={(e) => update({ hook: e.target.value.trim() })}
                    />
                  </label>
                  <div className="subtext">
                    Use an audited, deployed Token-2022 program. Meteora removes the hook when the curve
                    completes. Blank keeps the standard SPL route.
                  </div>
                </>
              ) : (
                <div className="subtext">Optional Token-2022 logic for transfers before migration.</div>
              )}
              <div className="between">
                <span>Token decimals</span>
                <strong>6</strong>
              </div>
              {!ray && (
                <>
                  <div className="between">
                    <span>Curve trading fee</span>
                    <strong>1%</strong>
                  </div>
                  <div className="between">
                    <span>Permanent LP lock</span>
                    <strong>100%</strong>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        {errors.length > 0 && (
          <div className="alert">
            <AlertTriangle size={17} />
            <div>
              {errors.map((e) => (
                <div key={e}>{e}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
