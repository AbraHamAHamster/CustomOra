import bs58 from 'bs58'
import { MAX_TAX_BPS, maxSupply, type Protocol } from './model'

export type LaunchReceipt = {
  protocol: Protocol
  mint: string
  signature: string
  status: 'finalized'
  launchedAt: number
  name: string
  symbol: string
  supply: number
  taxBps?: number
}

export function validMint(id: unknown): id is string {
  return (
    typeof id === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(id) && bs58.decode(id).length === 32
  )
}
export function validSignature(id: unknown): id is string {
  return (
    typeof id === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(id) && bs58.decode(id).length === 64
  )
}

// This read-only, same-origin registry is the source of membership. Its publisher must
// verify launch transactions. Shape validation alone cannot establish on-chain provenance.
export function parseRegistry(data: unknown): LaunchReceipt[] {
  if (!data || typeof data !== 'object') throw Error('Missing launch registry')
  const header = data as Record<string, unknown>
  if (
    header.version !== 1 ||
    header.source !== 'customora' ||
    header.network !== 'mainnet-beta' ||
    !Array.isArray(header.launches)
  )
    throw Error('Invalid Customora launch registry')
  const mints = new Set<string>()
  const signatures = new Set<string>()
  const launches: LaunchReceipt[] = []
  for (const row of header.launches) {
    if (!row || typeof row !== 'object') throw Error('Malformed launch')
    const { status, protocol, mint, signature, name, symbol, supply, launchedAt, taxBps } = row
    if (
      status !== 'finalized' ||
      (protocol !== 'meteora' && protocol !== 'raydium') ||
      !validMint(mint) ||
      !validSignature(signature) ||
      typeof name !== 'string' ||
      !name.trim() ||
      new TextEncoder().encode(name).length > 32 ||
      typeof symbol !== 'string' ||
      !/^[A-Z0-9]{1,10}$/.test(symbol) ||
      !Number.isSafeInteger(supply) ||
      supply < 100 ||
      supply > maxSupply ||
      (taxBps !== undefined &&
        (!Number.isInteger(taxBps) ||
          taxBps < 0 ||
          taxBps > MAX_TAX_BPS ||
          (taxBps > 0 && protocol !== 'meteora'))) ||
      !Number.isSafeInteger(launchedAt) ||
      launchedAt < Date.UTC(2020, 0, 1) ||
      launchedAt > Date.now() + 60_000 ||
      mints.has(mint) ||
      signatures.has(signature)
    )
      throw Error('Invalid or duplicate launch')
    mints.add(mint)
    signatures.add(signature)
    launches.push({
      status,
      protocol,
      mint,
      signature,
      name: name.trim(),
      symbol,
      supply,
      launchedAt,
      ...(taxBps ? { taxBps } : {}),
    })
  }
  return launches.sort((a, b) => b.launchedAt - a.launchedAt)
}
