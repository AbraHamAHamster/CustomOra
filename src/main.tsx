import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Wallet,
  FolderOpen,
  ChartSpline,
  ArrowRight,
  Bookmark,
  Trash2,
  Check,
  ShieldCheck,
  RotateCcw,
  ArrowUpRight,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import './style.css'
import './home.css'
import './explore.css'
import './launch.css'
import { Mainnet } from './Mainnet'
import { availability } from './launchClient'
import { recovery } from './launchWallet'
import type { Availability } from './launchApi'
import { Fees } from './ClaimFees'
import { Explore } from './Explore'
import { TokenPage } from './TokenPage'
import { Home, studioPath, type Navigate } from './Home'
import { Solana, Waves } from './art'
import {
  initial,
  isStandard,
  protocols,
  destinations,
  curve,
  issues,
  parseLimits,
  snapshot,
  configsUrl,
  format,
  type Launch,
  type Protocol,
} from './model'
import { withPreset } from './presets'
import { Settings } from './Settings'
import { Allocation, Preview } from './Chart'
import { Dialog, Guide, Review, useWallet, WalletDialog } from './Dialogs'

type Draft = { id: string; date: number; data: Launch }
type Modal = 'mainnet' | 'review' | 'drafts' | 'wallet' | 'guide' | 'reset' | 'chart' | null
const key = 'customora.drafts.v2'
function readDrafts(): Draft[] {
  try {
    const drafts = JSON.parse(localStorage.getItem(key) || '[]')
    if (!Array.isArray(drafts)) return []
    return drafts.filter(
      (v) =>
        v?.data &&
        v.id &&
        typeof v.data.name === 'string' &&
        typeof v.data.image === 'string' &&
        (!v.data.image || v.data.image.startsWith('data:image/')),
    )
  } catch {
    return []
  }
}
function currentPage() {
  const path = window.location.pathname.replace(/\/+$/, '')
  return path === '/fees' ||
    path === '/launchpad' ||
    path === '/explore' ||
    path.startsWith('/token/') ||
    path === '/token'
    ? path
    : '/'
}

function selectedProtocol(): Protocol | undefined {
  const platform = new URLSearchParams(window.location.search).get('platform')
  return platform === 'raydium' || platform === 'meteora' ? platform : undefined
}

function App() {
  const [page, setPage] = useState(currentPage)
  const studio = page === '/launchpad'
  const tokenPage = page === '/token' || page.startsWith('/token/')
  const [d, set] = useState<Launch>(() => ({
    ...initial,
    protocol: studio ? (selectedProtocol() ?? initial.protocol) : initial.protocol,
  }))
  const [modal, show] = useState<Modal>(null)
  const [drafts, setDrafts] = useState<Draft[]>(readDrafts)
  const [current, setCurrent] = useState('')
  const [version, remount] = useState(0)
  const [toast, flash] = useState('')
  const timeout = useRef(0)
  const [limits, setLimits] = useState(snapshot)
  const [feed, setFeed] = useState('Checking Raydium limits…')
  const wallet = useWallet()
  const address = wallet.session?.address
  const [service, setService] = useState<Availability>({ enabled: false })
  const [resume, setResume] = useState(false)
  const [recheck, setRecheck] = useState(0)
  const refresh = () => setRecheck((n) => n + 1)
  useEffect(() => {
    let active = true
    availability().then((value) => {
      if (active) setService(value)
    })
    return () => {
      active = false
    }
  }, [page, recheck])
  useEffect(() => {
    let active = true
    setResume(false)
    if (address)
      void recovery(address, d.protocol)
        .then((result) => {
          if (active) setResume(!!result)
        })
        .catch(() => {})
    return () => {
      active = false
    }
  }, [address, recheck, d.protocol])
  const close = () => show(null)
  const syncRoute = () => {
    const next = currentPage()
    const platform = selectedProtocol()
    if (next === '/launchpad' && platform)
      set((old) =>
        old.protocol === platform ? old : { ...old, protocol: platform, bend: 0, taxBps: 0, hook: '' },
      )
    setPage(next)
    close()
  }
  useEffect(() => {
    window.addEventListener('popstate', syncRoute)
    return () => window.removeEventListener('popstate', syncRoute)
  }, [])
  useEffect(() => {
    if (tokenPage) return
    document.title = studio
      ? 'Launchpad · Customora'
      : page === '/fees'
        ? 'Claim fees · Customora'
        : page === '/explore'
          ? 'Explore tokens · Customora'
          : 'Customora · Solana token launch studio'
    if (studio) {
      const query = new URLSearchParams(location.search)
      query.set('platform', d.protocol)
      history.replaceState(history.state, '', '/launchpad?' + query + location.hash)
    }
  }, [studio, page, d.protocol])
  const openPath = (path: string) => {
    if (path === '/launchpad') path = studioPath(d.protocol)
    if (path !== location.pathname + location.search) history.pushState({}, '', path)
    syncRoute()
    window.scrollTo({ top: 0, behavior: 'instant' })
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true }),
    )
  }
  const go: Navigate = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    const link = e.currentTarget
    openPath(link.pathname + link.search)
  }
  const model = curve(d, limits),
    errors = issues(d, limits)
  useEffect(() => {
    if (!studio || d.protocol !== 'raydium') return
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6500)
    let active = true
    setFeed('Checking Raydium limits…')
    fetch(configsUrl, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then((r) => r.json())
      .then(parseLimits)
      .then((values) => {
        if (!active) return
        setLimits(values)
        setFeed(
          'Raydium API · ' + format(values.supply) + ' tokens minimum · ' + values.raise + ' SOL minimum',
        )
      })
      .catch(() => {
        if (active) {
          setLimits(snapshot)
          setFeed('Raydium API unavailable. Using saved limits.')
        }
      })
      .finally(() => clearTimeout(timer))
    return () => {
      active = false
      controller.abort()
      clearTimeout(timer)
    }
  }, [studio, d.protocol])
  const notice = (text: string) => {
    clearTimeout(timeout.current)
    flash(text)
    timeout.current = window.setTimeout(() => flash(''), 3000)
  }
  const persist = (next: Draft[]) => {
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setDrafts(next)
      return true
    } catch {
      notice('Could not save. Check browser storage or use a smaller logo.')
      return false
    }
  }
  const restore = (data: Launch, id = '') => {
    set(data)
    setCurrent(id)
    remount((n) => n + 1)
    close()
    if (!studio) openPath(studioPath(data.protocol))
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const save = (id = current) => {
    const draft = { id: id || crypto.randomUUID(), date: Date.now(), data: d }
    if (persist([draft, ...drafts.filter((x) => x.id !== draft.id)])) {
      setCurrent(draft.id)
      notice('Draft saved on this device')
    }
  }
  const showChart = () => show('chart')
  return (
    <>
      <header>
        <div className="shell top">
          <a href="/" onClick={go} className="brand" aria-label="Customora home">
            <img src="/customora.svg" alt="" />
            Customora
          </a>
          <nav aria-label="Main">
            <a
              href="/"
              className={page === '/' ? 'active' : ''}
              aria-current={page === '/' ? 'page' : undefined}
              onClick={go}
            >
              Home
            </a>
            <a
              href="/explore"
              aria-label="Explore tokens"
              className={page === '/explore' || tokenPage ? 'active' : ''}
              aria-current={page === '/explore' ? 'page' : undefined}
              onClick={go}
            >
              Explore<span className="nav-extra"> tokens</span>
            </a>
            <a
              href="/launchpad"
              className={studio ? 'active' : ''}
              aria-current={studio ? 'page' : undefined}
              onClick={go}
            >
              Launchpad
            </a>
            <a
              href="/fees"
              aria-label="Claim fees"
              className={page === '/fees' ? 'active' : ''}
              aria-current={page === '/fees' ? 'page' : undefined}
              onClick={go}
            >
              <span className="fee-prefix">Claim&nbsp;</span>
              <span className="fee-nav">fees</span>
            </a>
            <button
              onClick={() => show('drafts')}
              aria-label={'My drafts' + (drafts.length ? ' ' + drafts.length : '')}
            >
              <span>
                <span className="draft-prefix">My </span>
                <span className="draft-nav">drafts</span>
              </span>
              {drafts.length > 0 && <i>{drafts.length}</i>}
            </button>
            <button onClick={() => show('guide')}>
              Docs
              <ArrowUpRight className="arrow-out" />
            </button>
          </nav>
          <div className="network">
            <Solana />
            Solana
          </div>
          <div className="socials">
            <a
              href="https://x.com/TryCustomOra"
              target="_blank"
              rel="noreferrer"
              aria-label="Customora on X"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
            <a
              href="https://github.com/AbraHamAHamster/CustomOra"
              target="_blank"
              rel="noreferrer"
              aria-label="Customora on GitHub"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
              </svg>
            </a>
          </div>
          <button className="primary wallet" onClick={() => show('wallet')}>
            <Wallet />
            {address ? address.slice(0, 4) + '…' + address.slice(-4) : 'Connect wallet'}
          </button>
        </div>
      </header>
      {page === '/fees' ? (
        <Fees session={wallet.session} connect={() => show('wallet')} go={go} />
      ) : tokenPage ? (
        <TokenPage key={page} mint={page.slice(7)} go={go} notice={notice} />
      ) : page === '/explore' ? (
        <Explore notice={notice} go={go} />
      ) : !studio ? (
        <Home
          live={service.enabled}
          go={go}
          guide={() => show('guide')}
          apply={(demo) => {
            const next = withPreset(d, demo)
            if (
              (!isStandard(d) || d.protocol !== initial.protocol || d.supply !== initial.supply) &&
              !confirm(
                `Apply this ${protocols[demo.protocol]} preset? This replaces the supply, curve, migration target and vesting, and clears transfer tax and hooks. Your token details, creator buy and saved drafts will stay intact.`,
              )
            )
              return
            restore(next, current)
          }}
        />
      ) : (
        <main>
          <Waves />
          <div className="shell">
            <div className="intro">
              <h1 tabIndex={-1}>
                Launch studio<span aria-hidden="true">.</span>
              </h1>
              <p>
                {service.enabled
                  ? 'Set up your token, review costs and launch on Solana.'
                  : 'Simulate your token’s price, supply and migration on Solana.'}
              </p>
              <div className="migration-route">
                <img src={d.protocol === 'meteora' ? '/meteora.svg' : '/raydium.png'} alt="" />
                {protocols[d.protocol]} <ArrowRight size={15} aria-label="migrates to" />{' '}
                {destinations[d.protocol]}
              </div>
              <button className="quick-preview" aria-label="Preview launch curve" onClick={showChart}>
                <ChartSpline size={16} /> Preview
              </button>
            </div>
            <div className="workspace">
              <Settings
                key={version}
                d={d}
                model={model}
                update={(patch) => set((old) => ({ ...old, ...patch }))}
                reset={() => show('reset')}
                errors={errors}
                feed={feed}
              />
              <div className="results">
                {resume && (
                  <button className="resume-launch" onClick={() => show('mainnet')}>
                    Resume {protocols[d.protocol]} launch <ArrowRight size={16} />
                  </button>
                )}
                <Preview d={d} model={model} expand={showChart} />
                <Allocation d={d} />
                <div className="actions">
                  <button className="secondary" onClick={() => save()}>
                    <Bookmark />
                    {current ? 'Update draft' : 'Save draft'}
                  </button>
                  <button className="primary" onClick={() => show('review')}>
                    Review launch
                    <ArrowRight />
                  </button>
                </div>
                <div className="safety">
                  <ShieldCheck size={14} />
                  {service.enabled
                    ? 'Preview free · Wallet approval required to launch'
                    : 'Simulation only · No funds required'}
                </div>
              </div>
            </div>
            <footer>
              <span>Customora</span>
              <button onClick={() => show('guide')}>
                How it works <ArrowUpRight size={14} />
              </button>
            </footer>
          </div>
        </main>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast.startsWith('Draft') && <Check size={17} />}
          {toast}
        </div>
      )}
      {modal === 'chart' && (
        <Dialog title="Inspect curve" close={close} wide>
          <Preview d={d} model={model} large />
        </Dialog>
      )}
      {modal === 'review' && (
        <Dialog title="Review launch" close={close}>
          <Review
            d={d}
            limits={limits}
            model={model}
            errors={errors}
            back={close}
            feed={feed}
            service={service}
            connected={!!address}
            resume={resume}
            launch={() => show('mainnet')}
          />
        </Dialog>
      )}
      {modal === 'mainnet' && (
        <Dialog title={wallet.session ? 'Mainnet launch' : 'Connect to launch'} close={close}>
          {wallet.session ? (
            <Mainnet
              key={wallet.session.address}
              d={d}
              session={wallet.session}
              service={service}
              refresh={refresh}
              close={close}
            />
          ) : (
            <WalletDialog {...wallet} close={close} stayOpen />
          )}
        </Dialog>
      )}
      {modal === 'guide' && (
        <Dialog title="Launch studio guide" close={close}>
          <Guide />
        </Dialog>
      )}
      {modal === 'wallet' && (
        <Dialog title={address ? 'Your wallet' : 'Connect wallet'} close={close}>
          <WalletDialog {...wallet} close={close} />
        </Dialog>
      )}
      {modal === 'reset' && (
        <Dialog title="Reset launch settings?" close={close}>
          <div className="stack">
            <p>This clears the current form. Saved drafts stay on this device.</p>
            <div className="actions">
              <button className="secondary" onClick={close}>
                Cancel
              </button>
              <button className="primary" onClick={() => restore(initial)}>
                <RotateCcw />
                Reset settings
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {modal === 'drafts' && (
        <Dialog title="My drafts" close={close}>
          <div className="stack">
            <p>Drafts are stored in this browser. Opening a draft replaces unsaved changes.</p>
            {drafts.length ? (
              drafts.map((x) => (
                <div key={x.id} className="draft">
                  <button onClick={() => restore(x.data, x.id)}>
                    {x.data.image ? <img alt="" src={x.data.image} /> : <Bookmark />}
                    <span>
                      <strong>
                        {x.data.name || 'Untitled token'}
                        {x.data.symbol ? ' · $' + x.data.symbol : ''}
                      </strong>
                      <small>
                        {protocols[x.data.protocol]} · {x.data.target} SOL ·{' '}
                        {new Date(x.date).toLocaleDateString()}
                      </small>
                    </span>
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Delete draft"
                    onClick={() => {
                      if (
                        confirm('Delete this saved draft?') &&
                        persist(drafts.filter((y) => y.id !== x.id)) &&
                        current === x.id
                      )
                        setCurrent('')
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))
            ) : (
              <div className="empty-state">
                <FolderOpen />
                <h3>No drafts yet</h3>
                <p>Save your settings to pick up where you left off.</p>
              </div>
            )}
            {!studio ? (
              <a className="primary" onClick={go} href="/launchpad">
                Open launchpad <ArrowRight />
              </a>
            ) : (
              <button
                className="primary"
                onClick={() => {
                  save('')
                  close()
                }}
              >
                <Bookmark />
                Save current settings as new
              </button>
            )}
          </div>
        </Dialog>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
