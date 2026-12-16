import { useState, type CSSProperties, type MouseEvent } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CirclePlay,
  GitCompareArrows,
  ShieldCheck,
  BookOpen,
  GitFork,
  ArrowUp,
} from 'lucide-react'
import { Dialog } from './Dialogs'
import { Preview } from './Chart'
import { curve, initial, presets, protocols, type Launch, type Protocol } from './model'
import { Orbit, Contours } from './Orbit'
import { TinyGraph } from './art'

const routes = ['meteora', 'raydium'] as const
export type Navigate = (e: MouseEvent<HTMLAnchorElement>) => void
export function studioPath(protocol?: Protocol) {
  return protocol ? '/launchpad?platform=' + protocol : '/launchpad'
}
function RouteLogo({ protocol }: { protocol: Protocol }) {
  return (
    <img src={protocol === 'meteora' ? '/meteora.svg' : '/raydium.png'} width="36" height="36" alt="" />
  )
}

function Compare({ go, close }: { go: Navigate; close: () => void }) {
  return (
    <Dialog title="Compare launchpads" close={close} wide>
      <div className="comparison">
        <table>
          <thead>
            <tr>
              <th scope="col">Feature</th>
              {routes.map((p) => (
                <th key={p} scope="col">
                  <RouteLogo protocol={p} />
                  {protocols[p]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Curve</th>
              <td>One or two price ranges</td>
              <td>Constant product</td>
            </tr>
            <tr>
              <th scope="row">Minimum supply</th>
              <td>100 tokens</td>
              <td>10 million tokens¹</td>
            </tr>
            <tr>
              <th scope="row">Target</th>
              <td>30–250 SOL</td>
              <td>30–250 SOL¹</td>
            </tr>
            <tr>
              <th scope="row">Low float</th>
              <td>12 installments</td>
              <td>Continuous vesting</td>
            </tr>
            <tr>
              <th scope="row">Transfer hooks</th>
              <td>Token-2022 drafts</td>
              <td>Unavailable on this route</td>
            </tr>
            <tr>
              <th scope="row">Migration</th>
              <td>DAMM v2</td>
              <td>Raydium CPMM</td>
            </tr>
            <tr>
              <td></td>
              {routes.map((p) => (
                <td key={p}>
                  <a href={studioPath(p)} onClick={go} className="route-link">
                    Use {p === 'meteora' ? 'Meteora' : 'Raydium'} <ArrowUpRight size={15} />
                  </a>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <p>
          ¹ These figures use the studio’s saved limits. Selecting Raydium checks its current SOL
          configuration.
        </p>
      </div>
    </Dialog>
  )
}

function Walkthrough({ apply }: { apply: (d: Launch) => void }) {
  const [example, setExample] = useState<Launch>({ ...initial, supply: 100 })
  const [inspect, setInspect] = useState(false)
  const m = curve(example)!
  return (
    <section className="how-to" id="how-it-works" aria-labelledby="how-title">
      <div className="example-content">
        <h2 id="how-title" tabIndex={-1}>
          How it works
        </h2>
        <p className="lead-in">Try the controls on a sample Meteora launch.</p>
        <div className="lesson">
          <div className="lesson-head">
            <span>01</span>
            <h3>Set your supply</h3>
          </div>
          <p>Fewer tokens mean a higher price per token at the same valuation.</p>
          <div className="lesson-options">
            {(
              [
                ['100', 100],
                ['1M', 1e6],
                ['1B', 1e9],
              ] as const
            ).map(([label, supply]) => (
              <button
                key={label}
                aria-pressed={example.supply === supply}
                onClick={() => setExample({ ...example, supply })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="lesson">
          <div className="lesson-head">
            <span>02</span>
            <h3>Shape the curve</h3>
          </div>
          <p>
            Sell {m.sale}% of the tokens on the curve and reserve {m.pool}% for the pool.
          </p>
          <div className="lesson-options">
            {(['Gentle', 'Balanced', 'Steep'] as const).map((shape) => (
              <button
                key={shape}
                aria-pressed={example.shape === shape}
                onClick={() => setExample({ ...example, shape, sell: presets[shape] })}
              >
                <TinyGraph type={shape} />
                {shape}
              </button>
            ))}
          </div>
        </div>
        <div className="lesson">
          <div className="lesson-head">
            <span>03</span>
            <h3>Set a migration target</h3>
            <strong>{example.target} SOL</strong>
          </div>
          <p>The curve needs to collect this much SOL before migration.</p>
          <input
            aria-label="Example migration target"
            type="range"
            min={30}
            max={250}
            value={example.target}
            onChange={(e) => setExample({ ...example, target: Number(e.target.value) })}
            style={{ '--filled': ((example.target - 30) / 220) * 100 + '%' } as CSSProperties}
          />
        </div>
      </div>
      <div className="demo-preview">
        <Preview d={example} model={m} initialPrice expand={() => setInspect(true)} />
        <button className="secondary" onClick={() => apply(example)}>
          Use these settings in Launchpad <ArrowRight />
        </button>
      </div>
      {inspect && (
        <Dialog wide title="Inspect example" close={() => setInspect(false)}>
          <Preview large d={example} model={m} initialPrice />
        </Dialog>
      )}
    </section>
  )
}

export function Home({
  go,
  guide,
  apply,
}: {
  go: Navigate
  guide: () => void
  apply: (d: Launch) => void
}) {
  const [compare, setCompare] = useState(false)
  return (
    <main className="home">
      <div className="hero-stage">
        <section className="shell home-shell hero">
          <div className="hero-copy">
            <span className="eyebrow">
              <i />
              Simulation mode
            </span>
            <h1 tabIndex={-1}>
              Launch tokens.
              <br />
              <em>Your way.</em>
            </h1>
            <p>
              Set your supply, shape the bonding curve, and simulate a Solana token launch on Meteora or
              Raydium.
            </p>
            <div className="hero-actions">
              <a href="/launchpad" onClick={go} className="primary">
                Open launchpad <ArrowRight />
              </a>
              <a
                href="#how-it-works"
                className="secondary"
                onClick={(e) => {
                  e.preventDefault()
                  document.getElementById('how-title')?.focus({ preventScroll: true })
                  document
                    .getElementById('how-it-works')
                    ?.scrollIntoView({
                      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                        ? 'instant'
                        : 'smooth',
                    })
                }}
              >
                <CirclePlay />
                How it works
              </a>
            </div>
          </div>
          <Orbit />
        </section>
      </div>
      <div className="shell home-shell">
        <section className="routes" aria-labelledby="choice-title">
          <div className="between routes-heading">
            <h2 id="choice-title">Choose a launchpad</h2>
            <button className="compare" onClick={() => setCompare(true)}>
              <GitCompareArrows size={17} />
              Compare<span> launchpads</span>
            </button>
          </div>
          <div className="route-grid">
            {routes.map((p) => (
              <a
                key={p}
                className={'route-card ' + p}
                href={studioPath(p)}
                onClick={go}
                aria-label={'Open ' + protocols[p]}
              >
                <Contours ray={p === 'raydium'} />
                <div className="route-title">
                  <RouteLogo protocol={p} />
                  <h3>{protocols[p]}</h3>
                </div>
                <p>
                  {p === 'meteora'
                    ? 'Fine-tune early pricing with custom curves, low float, and transfer hooks.'
                    : 'Use a constant-product curve with configurable supply and vesting.'}
                </p>
                <span className="route-link">
                  Open {p === 'meteora' ? 'Meteora' : 'Raydium'} <ArrowUpRight size={17} />
                </span>
              </a>
            ))}
          </div>
        </section>
        <Walkthrough apply={apply} />
        <footer className="home-footer">
          <span>
            <ShieldCheck size={16} />
            Simulation only · No funds required
          </span>
          <div>
            <button onClick={guide}>
              <BookOpen size={16} />
              Docs
            </button>
            <a href="https://github.com/AbraHamAHamster/CustomOra" target="_blank" rel="noreferrer">
              <GitFork size={16} />
              GitHub
            </a>
            <button aria-label="Back to top" onClick={() => window.scrollTo(0, 0)}>
              <ArrowUp size={16} />
            </button>
          </div>
        </footer>
      </div>
      {compare && <Compare close={() => setCompare(false)} go={go} />}
    </main>
  )
}
