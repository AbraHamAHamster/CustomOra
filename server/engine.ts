import { Connection, PublicKey, VersionedTransaction, Transaction } from '@solana/web3.js'
import { LAUNCHPAD_PROGRAM, LAUNCHPAD_CONFIG, LAUNCHPAD_PLATFORM } from '@raydium-io/raydium-sdk-v2'
import bs58 from 'bs58'
import { Buffer } from 'buffer'
import { assemble, priorityFee, type Spec } from '../src/chain/assemble'
import { initial, issues, metadataIssues, parseSol, type Launch } from '../src/model'
import { validMint, validSignature } from '../src/launchRegistry'
import { decode64, proofMessage, type Intent, type Progress, type Quote } from '../src/launchApi'
import { mainnetGenesis, verifiedReceipt } from './launches'
import type { Publisher } from './pinata'
import { RpcUnavailable, SubmissionRejected, chainReason } from './rpc'
import type { Job, Store } from './store'

export class Refusal extends Error {}
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Refusal(message)
}
const uuid = (v: unknown) =>
  typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v)
export function validateIntent(i: Intent) {
  check(
    i && uuid(i.id) && Number.isSafeInteger(i.issued) && Math.abs(Date.now() - i.issued) < 300000,
    'Upload approval expired. Start again.',
  )
  const d = i.d
  check(
    d &&
      Object.keys(d).every((k) => Object.hasOwn(initial, k) || k === 'twitter' || k === 'telegram') &&
      [d.twitter, d.telegram].every((v) => v === undefined || typeof v === 'string') &&
      Object.entries(initial)
        .filter(([k]) => k !== 'taxBps')
        .every(([k, v]) => Object.hasOwn(d, k) && typeof d[k as keyof Launch] === typeof v),
    'Invalid launch plan.',
  )
  check(
    !d.image &&
      !d.hook &&
      d.description.length <= 500 &&
      d.website.length <= 200 &&
      d.buy.length <= 21 &&
      !/[\p{Cc}\p{Cf}]/u.test(d.name),
    'Remove custom hooks and check the token details.',
  )
  const problems = [...issues(d), ...metadataIssues(d)]
  check(!problems.length, problems[0])
  const keys = [i.creator, i.mint, ...(d.protocol === 'meteora' ? [i.config] : [])]
  check(
    keys.every((id) => validMint(id) && PublicKey.isOnCurve(id)) &&
      new Set(keys).size === keys.length &&
      (d.protocol === 'meteora' || i.config === '') &&
      i.mint.endsWith(d.suffix),
    'Invalid launch addresses.',
  )
  check(
    typeof i.pixels === 'string' && i.pixels.length === 349528 && decode64(i.pixels).length === 262144,
    'Choose a valid token image.',
  )
}

export async function verifyIntent(intent: Intent, signature: string) {
  validateIntent(intent)
  check(validSignature(signature), 'Missing wallet authorization.')
  const key = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(bs58.decode(intent.creator)),
    'Ed25519',
    false,
    ['verify'],
  )
  check(
    await crypto.subtle.verify(
      'Ed25519',
      key,
      new Uint8Array(bs58.decode(signature)),
      await proofMessage(intent),
    ),
    'The wallet authorization does not match this plan.',
  )
}

async function rayAccounts(rpc: Connection) {
  const items = await rpc.getMultipleAccountsInfo([LAUNCHPAD_CONFIG, LAUNCHPAD_PLATFORM], 'confirmed')
  return items.map((a) => {
    check(a && a.owner.equals(LAUNCHPAD_PROGRAM), 'Raydium accounts unavailable.')
    return a.data.toString('base64')
  })
}
function progress(body: Job): Progress {
  const { phase, step, steps, setupSignature, signature, error, receipt } = body
  return { phase, step, steps, setupSignature, signature, error, receipt }
}
export class LaunchEngine {
  constructor(
    readonly rpc: Connection,
    readonly store: Store,
    readonly storage: 'cloud' | 'pinata',
    readonly publish: (mint: string) => Publisher,
    readonly trialUri: (mint: string) => string,
  ) {}
  async mainnet() {
    check(
      (await this.rpc.getGenesisHash().catch((e) => {
        throw e instanceof RpcUnavailable
          ? e
          : new RpcUnavailable('Solana could not verify the network. Try again.')
      })) === mainnetGenesis,
      'Check the Solana mainnet RPC configuration.',
    )
  }
  async save(id: string, revision: number, body: Job) {
    const result = await this.store('save', id, { revision, body, receipt: body.receipt })
    check(result, 'Launch state changed. Check the current status before continuing.')
    return progress(body)
  }
  async load(id: string): Promise<{ revision: number; body: Job }> {
    check(uuid(id), 'Invalid launch ID.')
    const job = await this.store('get', id)
    check(job, 'No pending launch found.')
    return job
  }
  async begin(i: Intent, signature: string) {
    await verifyIntent(i, signature)
    check(i.storage === this.storage, 'Upload provider changed. Review the new provider.')
    const { creator, mint, config, d, id } = i
    await this.mainnet()
    // We only need lamport balances here. Never download arbitrary account data
    // on a creator-supplied address. An empty wallet stops after one balance read.
    const balance = async (address: string) => this.rpc.getBalance(new PublicKey(address), 'confirmed')
    const funds = await balance(creator)
    check(
      Number.isSafeInteger(funds) && BigInt(funds) > parseSol(d.buy)!,
      'Fund your Solana wallet for fees, rent and the optional buy.',
    )
    for (const id of config ? [mint, config] : [mint]) {
      check((await balance(id)) === 0, 'Mint or config already exists. Check your previous launch.')
    }
    const spec: Spec = { creator, mint, config, d }
    const accounts = d.protocol === 'raydium' ? await rayAccounts(this.rpc) : []
    // Check the chosen configuration, quote and packet sizes before pinning any files.
    const trial = await assemble({ ...spec, accounts, uri: this.trialUri(mint), blockhash: mint })
    const claim = await this.store('claim', id, { creator, mint })
    check(!claim?.limited, 'Upload limit reached. Please try again later.')
    check(claim?.claimed, 'This launch has already been requested. Resume it instead.')
    let uri: string
    try {
      ;({ uri } = await this.publish(mint)(d, decode64(i.pixels)))
    } catch {
      await this.save(id, 0, {
        spec,
        phase: 'failed',
        uri: '',
        step: 0,
        steps: 0,
        error: 'Metadata upload failed. Check the storage service and retry with a fresh launch.',
      })
      throw new Refusal('Metadata upload failed. Check the storage service and retry with a fresh launch.')
    }
    return this.save(id, 0, { phase: 'ready', spec, uri, step: 0, steps: trial.transactions.length })
  }
  async quote(id: string): Promise<Quote> {
    const { body, revision } = await this.load(id)
    check(body.phase === 'ready', 'Check launch status before requesting another approval.')
    await this.mainnet()
    const { spec, step, uri } = body
    const accounts = spec.d.protocol === 'raydium' ? await rayAccounts(this.rpc) : []
    const {
      context,
      value: { blockhash, lastValidBlockHeight },
    } = await this.rpc.getLatestBlockhashAndContext('confirmed')
    const { transactions, minimumOutput } = await assemble({ ...spec, accounts, uri, blockhash })
    check(transactions.length === body.steps, 'Launch steps changed. Please review the plan.')
    const tx = transactions[step]
    const message = tx.compileMessage()
    const [balance, fee, sim] = await Promise.all([
      this.rpc.getBalance(new PublicKey(spec.creator), 'confirmed'),
      this.rpc.getFeeForMessage(message, 'confirmed'),
      this.rpc.simulateTransaction(new VersionedTransaction(message), {
        sigVerify: false,
        minContextSlot: context.slot,
        commitment: 'confirmed',
        accounts: { addresses: [spec.creator], encoding: 'base64' },
      }),
    ])
    const after = sim.value.accounts?.[0]?.lamports
    check(!sim.value.err, 'Launch check failed. ' + chainReason(sim.value.err) + ' Nothing was submitted.')
    check(after != null && fee.value != null, 'Solana could not estimate fees. Retry the launch check.')
    const cost = balance - after
    check(Number.isSafeInteger(cost) && cost >= 0, 'Wallet balance changed. Retry the launch check.')
    const quote = {
      blockhash,
      validUntil: lastValidBlockHeight,
      minContextSlot: context.slot,
      priority: priorityFee,
      message: tx.serializeMessage().toString('base64'),
      accounts,
      uri,
      step,
      steps: transactions.length,
      minimum: minimumOutput,
      cost: Math.max(cost, fee.value),
      fee: fee.value,
    }
    await this.save(id, revision, { ...body, quote, error: undefined })
    return quote
  }
  async submit(id: string, encoded: string) {
    const { body, revision } = await this.load(id)
    const q = body.quote
    check(body.phase === 'ready' && q, 'This approval is no longer current. Check launch status.')
    check(typeof encoded === 'string' && encoded.length <= 1644, 'Invalid transaction size.')
    const wire = Buffer.from(encoded, 'base64')
    check(
      wire.length <= 1232 &&
        wire[0] >= 2 &&
        wire[0] <= 3 &&
        wire.subarray(1 + 64 * wire[0]).toString('base64') === q.message,
      'Wallet changed the launch. Nothing was submitted.',
    )
    const tx = Transaction.from(wire)
    check(
      tx.serializeMessage().toString('base64') === q.message && tx.verifySignatures(),
      'Missing or invalid signatures.',
    )
    await this.mainnet()
    check(
      (await this.rpc.getBlockHeight({ commitment: 'confirmed', minContextSlot: q.minContextSlot })) <
        q.validUntil - 15,
      'Approval expired. Request a fresh approval. Nothing was submitted.',
    )
    const signature = bs58.encode(tx.signature!)
    // Reserve the exact signature before broadcasting, including if the RPC times out.
    const pending: Job = { ...body, phase: 'pending', signature, error: undefined }
    const next = await this.save(id, revision, pending)
    try {
      const accepted = await this.rpc.sendRawTransaction(wire, {
        skipPreflight: false,
        preflightCommitment: 'confirmed',
        minContextSlot: q.minContextSlot,
        // Ask this verified node to forward the SAME approved signature
        // through its validity window, without creating another submission.
        maxRetries: 30,
      })
      if (accepted !== signature) throw Error('Unexpected receipt')
    } catch (error) {
      if (error instanceof SubmissionRejected)
        return this.save(id, revision + 1, {
          ...body,
          phase: 'ready',
          quote: undefined,
          signature: undefined,
          error: error.message,
        })
      // The node may have relayed the wire even if its reply was lost.
      return this.save(id, revision + 1, {
        ...pending,
        error: 'RPC confirmation unavailable. Checking the original signature. Do not sign again.',
      })
    }
    return next
  }
  async status(id: string): Promise<Progress> {
    const { body, revision } = await this.load(id)
    if (body.phase !== 'pending') return progress(body)
    const { signature, quote, spec } = body
    check(signature && quote, 'Missing transaction record.')
    await this.mainnet()
    const status = (await this.rpc.getSignatureStatuses([signature], { searchTransactionHistory: true }))
      .value[0]
    if (!status || status.confirmationStatus !== 'finalized') {
      if (!status && (await this.rpc.getBlockHeight('finalized')) > quote.validUntil + 32) {
        const seen = await this.rpc.getTransaction(signature, {
          commitment: 'finalized',
          maxSupportedTransactionVersion: 0,
        })
        if (!seen)
          return this.save(id, revision, {
            ...body,
            phase: 'ready',
            quote: undefined,
            signature: undefined,
            error: 'Transaction expired without confirmation. Retry this step with the same mint.',
          })
      }
      return progress(body)
    }
    if (status.err)
      return this.save(id, revision, {
        ...body,
        phase: 'ready',
        quote: undefined,
        signature: undefined,
        error:
          'Transaction failed on chain. ' +
          chainReason(status.err) +
          ' Network fees may have been charged.',
      })
    const tx = await this.rpc.getTransaction(signature, {
      commitment: 'finalized',
      maxSupportedTransactionVersion: 0,
    })
    if (!tx) return progress(body)
    const receipt = verifiedReceipt(
      {
        mint: spec.mint,
        protocol: spec.d.protocol,
        name: spec.d.name.trim(),
        symbol: spec.d.symbol,
        supply: spec.d.supply,
        taxBps: spec.d.taxBps,
        poolMessage: quote.message,
      },
      signature,
      tx,
    )
    if (body.step + 1 < body.steps) {
      return this.save(id, revision, {
        ...body,
        phase: 'ready',
        step: body.step + 1,
        signature: undefined,
        quote: undefined,
        setupSignature: signature,
        error: undefined,
      })
    }
    return this.save(id, revision, { ...body, phase: 'done', receipt, quote: undefined, error: undefined })
  }
}
