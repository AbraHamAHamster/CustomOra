// No Solana network access. A local wallet signs transactions, which end in this in-memory ledger.
import { Connection, PublicKey, Keypair, Transaction, type TransactionResponse } from '@solana/web3.js'
import {
  LAUNCHPAD_CONFIG,
  LAUNCHPAD_PROGRAM,
  LaunchpadConfig,
  PlatformConfig,
} from '@raydium-io/raydium-sdk-v2'
import { NATIVE_MINT } from '@solana/spl-token'
import bs58 from 'bs58'
import { LaunchEngine } from '../server/engine'
import { mainnetGenesis } from '../server/launches'
import { profileUrl } from '../server/pinata'
import type { Job, Store } from '../server/store'
import type { LaunchReceipt } from '../src/launchRegistry'
export function launchFixture() {
  const rpc = new Connection('http://127.0.0.1:8899', 'confirmed')
  const jobs = new Map<string, { revision: number; body: Job }>()
  const receipts: LaunchReceipt[] = []
  const sent = new Map<string, TransactionResponse>()
  const store: Store = async (op, id, value) => {
    const payload = value as { revision: number; body: Job; receipt?: LaunchReceipt }
    if (!id) throw Error('ID required')
    const job = jobs.get(id)
    if (op === 'get') return structuredClone(job)
    if (op === 'claim' && !job) {
      jobs.set(id, { revision: 0, body: { phase: 'uploading' } as Job })
      return { claimed: true }
    }
    if (op === 'save' && job && job.revision === payload.revision && !job.body.receipt) {
      job.revision++
      job.body = structuredClone(payload.body)
      if (payload.receipt) receipts.push(payload.receipt)
      return { revision: job.revision }
    }
    return null
  }
  const context = { slot: 1 }
  const account = (data: Buffer, owner: PublicKey) => ({ data, owner, lamports: 2e9, executable: false })
  const global = Buffer.alloc(LaunchpadConfig.span)
  NATIVE_MINT.toBuffer().copy(global, 19 + 8 * 8)
  rpc.getMultipleAccountsInfo = async (keys) =>
    keys[0].equals(LAUNCHPAD_CONFIG)
      ? [account(global, LAUNCHPAD_PROGRAM), account(Buffer.alloc(PlatformConfig.span), LAUNCHPAD_PROGRAM)]
      : [account(Buffer.alloc(0), PublicKey.default), null, null]
  rpc.getGenesisHash = async () => mainnetGenesis
  rpc.getLatestBlockhash = async () => ({
    blockhash: Keypair.generate().publicKey.toString(),
    lastValidBlockHeight: 200,
  })
  rpc.getLatestBlockhashAndContext = async () => ({ context, value: await rpc.getLatestBlockhash() })
  rpc.getBlockHeight = async () => 100
  let creator = ''
  rpc.getBalance = async (address) => {
    creator ||= address.toBase58()
    return address.toBase58() === creator ? 2e9 : 0
  }
  rpc.getFeeForMessage = async () => ({ context, value: 25000 })
  rpc.simulateTransaction = async () => ({
    context,
    value: {
      err: null,
      logs: [],
      accounts: [
        {
          lamports: 1.85e9,
          owner: PublicKey.default.toString(),
          data: [],
          executable: false,
          rentEpoch: 0,
        },
      ],
    },
  })
  rpc.sendRawTransaction = async (bytes) => {
    const tx = Transaction.from(bytes)
    if (!tx.verifySignatures()) throw Error('Bad signatures')
    const signature = bs58.encode(tx.signature!)
    sent.set(signature, {
      transaction: { message: tx.compileMessage(), signatures: [signature] },
      slot: 1,
      blockTime: Math.floor(Date.now() / 1000),
      meta: { err: null, fee: 10000, preBalances: [], postBalances: [] },
    })
    return signature
  }
  rpc.getSignatureStatuses = async (ids) => ({
    context,
    value: ids.map((id) =>
      sent.has(id) ? { slot: 1, confirmations: null, err: null, confirmationStatus: 'finalized' } : null,
    ),
  })
  rpc.getTransaction = async (id) => sent.get(id) ?? null
  const engine = new LaunchEngine(
    rpc,
    store,
    'cloud',
    (mint) => async () => ({ uri: profileUrl(mint), image: 'image' }),
    profileUrl,
  )
  return { engine, rpc, sent, receipts, jobs }
}
