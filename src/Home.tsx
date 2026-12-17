import { useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CirclePlay,
  Download,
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

const chapters = [
  [0, 'Overview'],
  [18.13, 'Token setup'],
  [28.27, 'Supply'],
  [44.27, 'Curve'],
  [50.67, 'Migration'],
  [58.67, 'Vesting'],
  [66.13, 'Creator buy'],
  [73.07, 'Review'],
  [79.47, 'Raydium'],
  [92.8, 'Export'],
] as const

function goToExample() {
  requestAnimationFrame(() => {
    document.getElementById('how-title')?.focus({ preventScroll: true })
    document.getElementById('how-it-works')?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  })
}

function Demo({ close }: { close: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [index, activate] = useState(0)
  const [failed, fail] = useState(false)
  return (
    <Dialog title="Launch walkthrough" wide close={close}>
      <div className="demo-film">
        <video
          ref={video}
          controls
          playsInline
          autoPlay={new URLSearchParams(window.location.search).get('demo') !== '1'}
          aria-label="Customora launch simulation with Ember"
          poster="/demo/poster.jpg"
          src="/demo/customora.mp4"
          onError={() => fail(true)}
          onTimeUpdate={(e) => {
            const current = e.currentTarget.currentTime
            activate(chapters.filter(([s]) => s <= current).length - 1)
          }}
        >
          <track kind="captions" src="/demo/captions.vtt" srcLang="en" label="English" />
        </video>
        {failed ? (
          <p>
            Playback unavailable.{' '}
            <a href="/demo/customora.mp4" download>
              Download the video
            </a>{' '}
            or <a href="/demo/captions.vtt">read the captions</a>.
          </p>
        ) : (
          <div className="chapter-list" role="group" aria-label="Video chapters">
            {chapters.map(([time, label], i) => (
              <button
                key={label}
                aria-current={index === i ? 'time' : undefined}
                onClick={() => {
                  const player = video.current
                  if (!player) return
                  player.currentTime = time
                  void player.play().catch(() => {})
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="film-footer">
          <div className="plans" aria-label="Video and sample plan downloads">
            <a
              href="https://github.com/AbraHamAHamster/CustomOra/raw/refs/heads/main/docs/demo/Customora.mp4"
              target="_blank"
              rel="noreferrer"
              aria-label="Download full-quality 1080p video"
            >
              <Download /> 1080p
            </a>
            <a href="/demo/ember-meteora.json" download>
              <Download /> Meteora JSON
            </a>
            <a href="/demo/ember-raydium.json" download>
              <Download /> Raydium JSON
            </a>
          </div>
          <button
            onClick={() => {
              close()
              goToExample()
            }}
          >
            Try the controls <ArrowRight />
          </button>
        </div>
      </div>
    </Dialog>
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
  const [demo, setDemo] = useState(() => new URLSearchParams(window.location.search).get('demo') === '1')
  const closeDemo = () => {
    setDemo(false)
    const url = new URL(window.location.href)
    if (url.searchParams.has('demo')) {
      url.searchParams.delete('demo')
      history.replaceState(history.state, '', url)
    }
  }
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
              <button
                type="button"
                className="secondary"
                onClick={() => setDemo(true)}
                aria-haspopup="dialog"
              >
                <CirclePlay /> Watch demo{' '}
                <span className="run-time" aria-hidden="true">
                  1:46
                </span>
              </button>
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
            <a
              href="#how-it-works"
              onClick={(e) => {
                e.preventDefault()
                goToExample()
              }}
            >
              How it works
            </a>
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
      {demo && <Demo close={closeDemo} />}
      {compare && <Compare close={() => setCompare(false)} go={go} />}
    </main>
  )
}
