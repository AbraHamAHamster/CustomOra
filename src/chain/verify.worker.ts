import { assemble, priorityFee, type Spec } from './assemble'
import { decode64, encode64, type Quote } from '../launchApi'
import { generateMintSigner } from '../vanity'
import bs58 from 'bs58'
import { PublicKey } from '@solana/web3.js'
import { Buffer } from 'buffer'

export type LocalKey = { address: string; key: CryptoKey }
export type Signers = { mint: LocalKey; config?: LocalKey }
type Work =
  | { action: 'keys'; suffix: 'ora' | ''; meteora: boolean }
  | { action: 'verify'; spec: Spec; quote: Quote; keys: Signers }

async function generate(suffix: 'ora' | ''): Promise<LocalKey> {
  const { bytes, pair } = await generateMintSigner(suffix, { progress: (count) => postMessage({ count }) })
  return { address: bs58.encode(bytes), key: pair.privateKey }
}

self.onmessage = async ({ data }: { data: Work }) => {
  try {
    if (data.action === 'keys') {
      const mint = await generate(data.suffix)
      const config = data.meteora ? await generate('') : undefined
      postMessage({ value: { mint, config } })
      return
    }
    const { spec, quote: q, keys } = data
    if (q.accounts.length > 2 || q.accounts.some((a) => a.length > 16384)) throw Error()
    const { transactions, minimumOutput } = await assemble({
      ...spec,
      accounts: q.accounts,
      uri: q.uri,
      blockhash: q.blockhash,
    })
    const tx = transactions[q.step]
    if (
      !tx ||
      q.priority !== priorityFee ||
      !Number.isSafeInteger(q.fee) ||
      q.fee < priorityFee ||
      !Number.isSafeInteger(q.cost) ||
      q.cost < q.fee ||
      q.steps !== transactions.length ||
      q.minimum !== minimumOutput ||
      encode64(tx.serializeMessage()) !== q.message
    )
      throw Error()
    const msg = tx.compileMessage()
    const required = msg.accountKeys.slice(1, msg.header.numRequiredSignatures)
    const local = [keys.mint, keys.config]
    for (const key of required) {
      const signer = local.find((k) => k?.address === key.toBase58())
      if (!signer) throw Error()
      const sig = await crypto.subtle.sign('Ed25519', signer.key, decode64(q.message))
      tx.addSignature(new PublicKey(signer.address), Buffer.from(sig))
    }
    postMessage({ value: encode64(tx.serialize({ requireAllSignatures: false, verifySignatures: true })) })
  } catch (e) {
    postMessage({
      error:
        data.action === 'keys'
          ? 'Address generation failed. Use a recent browser or disable the suffix.'
          : 'The wallet request did not match this launch. No signature requested.',
    })
  }
}
