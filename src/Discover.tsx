import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, ArrowUpDown, GitCompareArrows, Search, Star, X } from 'lucide-react'
import { curve, destinations, protocols, type Launch, type Model } from './model'
import { launchPresets } from './presets'

const filters = ['All presets', 'Favorites', 'Meteora', 'Raydium'] as const
const metrics = ['Supply', 'Migration', 'For sale', 'Pool', 'Vested'] as const
type Metric = (typeof metrics)[number]
const sortOptions = metrics.flatMap(
  (metric) =>
    [
      { metric, direction: 1 },
      { metric, direction: -1 },
    ] as const,
)
const compact = new Intl.NumberFormat('en-US', { notation: 'compact' })
const rows = launchPresets.map(({ id, title, settings }) => {
  const model = curve(settings)!
  const { protocol, shape, supply, target } = settings
  const values = {
    Supply: supply,
    Migration: target,
    'For sale': model.sale,
    Pool: model.pool,
    Vested: model.locked,
  }
  const keywords = [title, protocols[protocol], shape, supply, compact.format(supply), target + ' SOL']
  return { id, title, settings, model, values, search: keywords.join(' ').toLowerCase() }
})

const favoriteKey = 'customora.favorites.v1'
function readFavorites(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(favoriteKey) || '[]')
    return rows.filter(({ id }) => Array.isArray(saved) && saved.includes(id)).map(({ id }) => id)
  } catch {
    return []
  }
}

function Sparkline({ model, id }: { model: Model; id: string }) {
  // Show the curve from first sale to migration, normalized per preset.
  const points = Array.from({ length: 49 }, (_, i) => {
    const fdv = model.fdv((model.sale * i) / 48)
    return i * 2 + ',' + (33 - (29 * (fdv - model.start)) / (model.end - model.start)).toFixed(2)
  })
  const line = 'M' + points.join(' L')
  const label = 'End price is ' + (model.end / model.start).toFixed(2) + '× the starting price'
  return (
    <svg className="sparkline" role="img" aria-label={label} viewBox="-1 0 101 39">
      <title>{label}</title>
      <defs>
        <linearGradient id={'fill-' + id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".36" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={line + ' V39 H0 Z'} fill={'url(#fill-' + id + ')'} />
      <path d={line} strokeWidth="1.9" strokeLinecap="round" fill="none" stroke="currentColor" />
      <circle cx="96" cy="4" r="2.65" fill="currentColor" />
    </svg>
  )
}

export function Discover({ apply, compare }: { apply: (d: Launch) => void; compare: () => void }) {
  const [filter, select] = useState<(typeof filters)[number]>('All presets')
  const [favorites, save] = useState(readFavorites)
  const [temporary, setTemporary] = useState(false)
  const [query, setQuery] = useState('')
  const [sort, order] = useState<{ metric: Metric; direction: 1 | -1 } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]'))
        return
      if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable]'))
        return
      e.preventDefault()
      input.current?.focus()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const favorite = (id: string) => {
    const next = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id]
    save(next)
    try {
      localStorage.setItem(favoriteKey, JSON.stringify(next))
      setTemporary(false)
    } catch {
      setTemporary(true)
    }
  }
  const terms = query.toLowerCase().trim().split(/\s+/)
  const results = rows.filter(
    ({ id, settings, search }) =>
      (filter === 'All presets' ||
        (filter === 'Favorites' ? favorites.includes(id) : filter.toLowerCase() === settings.protocol)) &&
      terms.every((term) =>
        /^\d+$/.test(term) ? search.split(' ').includes(term) : search.includes(term),
      ),
  )
  if (sort) results.sort((a, b) => (a.values[sort.metric] - b.values[sort.metric]) * sort.direction)
  const groups = (['meteora', 'raydium'] as const)
    .map((venue) => ({ venue, presets: results.filter((row) => row.settings.protocol === venue) }))
    .filter((group) => group.presets.length > 0)
  const emptyFavorites = filter === 'Favorites' && !favorites.length
  return (
    <section className="discover" aria-label="Launch presets">
      <div className="preset-bar">
        <div className="preset-tabs" role="group" aria-label="Filter by launchpad or favorite">
          {filters.map((option) => (
            <button key={option} aria-pressed={option === filter} onClick={() => select(option)}>
              {option === 'Favorites' && <Star size={16} />}
              {option}
              {option === 'All presets' && <span aria-hidden="true">{rows.length}</span>}
            </button>
          ))}
        </div>
        <div className="preset-controls">
          <div className="preset-search">
            <Search size={16} />
            <input
              ref={input}
              aria-label="Search presets"
              aria-keyshortcuts="/"
              autoComplete="off"
              placeholder="Search presets"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setQuery('')
                  e.currentTarget.blur()
                }
              }}
            />
            {query ? (
              <button
                aria-label="Clear search"
                onClick={() => {
                  setQuery('')
                  input.current?.focus()
                }}
              >
                <X size={16} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <label
            className={sort ? 'preset-sort sorted' : 'preset-sort'}
            title="Sort within each launchpad"
          >
            <ArrowUpDown size={15} />
            <span>{sort ? sort.metric + (sort.direction === 1 ? ' ↑' : ' ↓') : 'Sort'}</span>
            <select
              aria-label="Sort presets"
              value={sortOptions.findIndex(
                (o) => o.metric === sort?.metric && o.direction === sort.direction,
              )}
              onChange={(e) => order(sortOptions[Number(e.target.value)] ?? null)}
            >
              <option value={-1}>Default order</option>
              {sortOptions.map(({ metric, direction }, index) => (
                <option key={index} value={index}>
                  {metric} · {direction === 1 ? 'Low to high' : 'High to low'}
                </option>
              ))}
            </select>
          </label>
          <button
            className="compare"
            aria-label="Compare launchpads"
            aria-haspopup="dialog"
            onClick={compare}
          >
            <GitCompareArrows size={16} />
            Compare
          </button>
        </div>
      </div>
      {temporary && (
        <p role="status">Storage is unavailable. Favorites will reset when you leave this page.</p>
      )}
      <div className="preset-boards">
        {groups.map(({ venue, presets }) => (
          <section key={venue} className={'preset-board ' + venue} aria-labelledby={'group-' + venue}>
            <div className="board-title">
              <img
                src={venue === 'meteora' ? '/meteora.svg' : '/raydium.png'}
                alt=""
                width="27"
                height="27"
              />
              <h2 id={'group-' + venue}>{protocols[venue]}</h2>
              <span className="board-destination">
                <ArrowRight size={14} aria-label="Migrates to" />
                {destinations[venue]}
              </span>
            </div>
            <table className="presets" aria-label={protocols[venue] + ' launch presets'}>
              <thead>
                <tr>
                  <th scope="col">Preset</th>
                  <th scope="col">Curve</th>
                  <th scope="col">Supply</th>
                  <th scope="col">Migration</th>
                  <th scope="col" aria-label="Customize" />
                </tr>
              </thead>
              <tbody>
                {presets.map(({ id, title, settings, model, values }) => {
                  const starred = favorites.includes(id)
                  return (
                    <tr key={id}>
                      <th scope="row">
                        <div className="preset-name">
                          <button
                            className="star"
                            aria-label={'Favorite ' + title}
                            aria-pressed={starred}
                            onClick={() => favorite(id)}
                          >
                            <Star size={16} fill={starred ? 'currentColor' : 'none'} />
                          </button>
                          <div>
                            {title}
                            <small>
                              {values['For sale']}% sale · {values.Pool}% pool
                              {values.Vested > 0 && ' · ' + values.Vested + '% vested'}
                            </small>
                          </div>
                        </div>
                      </th>
                      <td className="preset-graph">
                        <Sparkline model={model} id={id} />
                        <span>{settings.shape}</span>
                      </td>
                      <td
                        className="preset-supply"
                        title={settings.supply.toLocaleString('en-US') + ' tokens'}
                      >
                        <span>Supply</span>
                        {compact.format(settings.supply)}
                      </td>
                      <td className="preset-target">
                        <span>Migration</span>
                        {settings.target} <small>SOL</small>
                      </td>
                      <td className="preset-action">
                        <button
                          className="customize"
                          aria-label={'Customize ' + title}
                          onClick={() => apply(settings)}
                        >
                          <span>Customize</span>
                          <ArrowUpRight size={15} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        ))}
      </div>
      {!results.length && (
        <div role="status" className="empty-presets">
          {emptyFavorites ? <Star /> : <Search />}
          <strong>{emptyFavorites ? 'No favorites yet' : 'No matching presets'}</strong>
          {emptyFavorites
            ? 'Star a preset to save it in this browser.'
            : 'Try another curve, supply or launchpad.'}
          <button
            onClick={() => {
              select('All presets')
              setQuery('')
            }}
          >
            Show all presets
          </button>
        </div>
      )}
    </section>
  )
}
