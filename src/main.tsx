import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Wallet,
  BookOpen,
  Rocket,
  FolderOpen,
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
import { Solana, Waves } from './art'
import {
  initial,
  protocols,
  curve,
  issues,
  parseLimits,
  snapshot,
  configsUrl,
  format,
  type Launch,
} from './model'
import { Settings } from './Settings'
import { Allocation, Preview } from './Chart'
import { Dialog, Guide, Review, useWallet, WalletDialog } from './Dialogs'

type Draft = { id: string; date: number; data: Launch }
type Modal = 'review' | 'drafts' | 'wallet' | 'guide' | 'reset' | 'chart' | null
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
function App() {
  const [d, set] = useState<Launch>(initial)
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
  const close = () => show(null)
  const model = curve(d, limits),
    errors = issues(d, limits)
  useEffect(() => {
    if (d.protocol !== 'raydium') return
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
  }, [d.protocol])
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
    window.scrollTo({ top: 0, behavior: 'smooth' })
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
          <a href="#" className="brand" aria-label="Customora home">
            <img src="/customora.svg" alt="" />
            Customora
          </a>
          <nav>
            <button className="active" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
              <Rocket />
              Create
            </button>
            <button onClick={() => show('drafts')}>
              <FolderOpen />
              My drafts{drafts.length > 0 && <i>{drafts.length}</i>}
            </button>
            <button onClick={() => show('guide')}>
              <BookOpen />
              Docs
              <ArrowUpRight className="arrow-out" />
            </button>
          </nav>
          <div className="network">
            <Solana />
            Solana
          </div>
          <button className="primary wallet" onClick={() => show('wallet')}>
            <Wallet />
            {address ? address.slice(0, 4) + '…' + address.slice(-4) : 'Connect wallet'}
          </button>
        </div>
      </header>
      <main>
        <Waves />
        <div className="shell">
          <div className="intro">
            <h1>Launch studio</h1>
            <p>Customize your token and simulate its launch on Solana.</p>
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
                Simulation only · No funds required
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
          <Review d={d} limits={limits} model={model} errors={errors} back={close} feed={feed} />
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
          </div>
        </Dialog>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
