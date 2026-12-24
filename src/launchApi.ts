import bs58 from 'bs58'
import type { Spec } from './chain/assemble'
import type { LaunchReceipt } from './launchRegistry'

export type Intent = Spec & { storage: 'cloud' | 'pinata'; id: string; issued: number; pixels: string }
export type Quote = {
  step: number
  steps: number
  uri: string
  accounts: string[]
  blockhash: string
  message: string
  minimum: string
  cost: number
  fee: number
  validUntil: number
  minContextSlot: number
  priority: number
}
export type Progress = {
  phase: 'ready' | 'pending' | 'done' | 'failed' | 'uploading'
  step: number
  steps: number
  signature?: string
  setupSignature?: string
  error?: string
  receipt?: LaunchReceipt
}
export type Availability = { enabled: boolean; storage?: 'cloud' | 'pinata'; reason?: string }

export function encode64(bytes: Uint8Array) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}
export function decode64(text: string) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
}
// A plain-text wallet proof binds one upload to the exact plan and logo, not a transaction.
export async function proofMessage(intent: Intent) {
  const buffer = new TextEncoder().encode(JSON.stringify(intent))
  const hash = bs58.encode(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)))
  return new TextEncoder().encode(
    [
      'Customora · customora.fun',
      'Authorize a public ' +
        (intent.storage === 'pinata' ? 'IPFS' : 'Cloud') +
        ' upload for $' +
        intent.d.symbol +
        '.',
      'This message cannot transfer funds.',
      'Network: Solana mainnet',
      'Wallet: ' + intent.creator,
      'New mint: ' + intent.mint,
      ...(intent.d.taxBps
        ? ['Fixed token transfer tax: ' + intent.d.taxBps / 100 + '% (creator can collect)']
        : []),
      'Plan: ' + hash,
      'Issued: ' + new Date(intent.issued).toISOString(),
    ].join('\n'),
  )
}
