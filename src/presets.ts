import { initial, presets, type Launch } from './model'

// Only economics and protocol settings belong to a preset. A creator's token,
// intended buy and address preference stay in the current editing session.
export type Economics = Pick<Launch, 'protocol' | 'supply' | 'shape' | 'sell' | 'bend' | 'target' | 'lock'>

export function withPreset(current: Launch, settings: Economics): Launch {
  const { protocol, supply, shape, sell, bend, target, lock } = settings
  return { ...current, protocol, supply, shape, sell, bend, target, lock, taxBps: 0, hook: '' }
}

function preset(id: string, title: string, overrides: Partial<Economics>) {
  const settings = { ...initial, ...overrides }
  if (settings.shape !== 'Custom') settings.sell = presets[settings.shape]
  return { id, title, settings }
}

export const launchPresets = [
  preset('standard', 'Standard', {}),
  preset('ray-standard', 'LaunchLab standard', { protocol: 'raydium' }),
  preset('gentle', 'Gentle rise', {
    protocol: 'raydium',
    supply: 100_000_000,
    shape: 'Gentle',
    target: 60,
  }),
  preset('hundred', '100 tokens', { supply: 100 }),
  preset('low-float', 'Low float', {
    supply: 1_000_000,
    lock: 40,
    target: 100,
  }),
  preset('ray-vest', 'Gradual unlock', {
    protocol: 'raydium',
    supply: 100_000_000,
    shape: 'Gentle',
    target: 100,
    lock: 40,
  }),
  preset('steep', 'Steep rise', {
    protocol: 'raydium',
    shape: 'Steep',
    target: 150,
  }),
  preset('split', 'Two-stage curve', {
    shape: 'Custom',
    supply: 10_000_000,
    bend: -30,
    target: 120,
  }),
]
