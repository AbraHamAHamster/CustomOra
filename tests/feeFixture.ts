import { Connection, Keypair, PublicKey, Transaction } from '@solana/web3.js'
import {
  TOKEN_2022_PROGRAM_ID,
  TransferFeeConfigLayout,
  ExtensionType,
  AccountType,
} from '@solana/spl-token'
import bs58 from 'bs58'
import { feeDestination } from '../src/chain/fees'
import { mainnetGenesis } from '../server/launches'

export function feeFixture(creator: string) {
  const mint = Keypair.generate().publicKey.toBase58(),
    token = { creator, mint, taxBps: 300 }
  const receipt = {
    mint,
    protocol: 'meteora',
    status: 'finalized',
    name: 'Orbit',
    symbol: 'ORB',
    supply: 1e9,
    taxBps: 300,
    launchedAt: Date.now() - 10000,
    signature: bs58.encode(new Uint8Array(64).fill(1)),
  }
  const destination = feeDestination(creator, mint)
  const source = Keypair.generate().publicKey
  const blockhash = Keypair.generate().publicKey.toBase58()
  const state = {
    sent: 0,
    withheld: 30250000n,
    mintFees: 1750000n,
    authority: creator,
    existing: true,
    tx: null as Transaction | null,
    confirmed: false,
    scanFails: false,
  }
  const account = (data: Buffer) => ({
    owner: TOKEN_2022_PROGRAM_ID,
    lamports: 2200000,
    data,
    executable: false,
    rentEpoch: 0,
  })
  function mintInfo() {
    const data = Buffer.alloc(170 + TransferFeeConfigLayout.span)
    data[44] = 6
    data[45] = 1
    data[165] = AccountType.Mint
    data.writeUInt16LE(ExtensionType.TransferFeeConfig, 166)
    data.writeUInt16LE(TransferFeeConfigLayout.span, 168)
    const rate = { epoch: 0n, transferFeeBasisPoints: 300, maximumFee: 2n ** 64n - 1n }
    TransferFeeConfigLayout.encode(
      {
        olderTransferFee: rate,
        newerTransferFee: rate,
        transferFeeConfigAuthority: PublicKey.default,
        withdrawWithheldAuthority: new PublicKey(state.authority),
        withheldAmount: state.mintFees,
      },
      data,
      170,
    )
    return account(data)
  }
  function info(id: PublicKey) {
    if (id.toBase58() === mint) return mintInfo()
    if (!id.equals(source) && !(state.existing && id.equals(destination))) return null
    const data = Buffer.alloc(178)
    new PublicKey(mint).toBuffer().copy(data)
    new PublicKey(creator).toBuffer().copy(data, 32)
    data[108] = 1
    data[165] = AccountType.Account
    data.writeUInt16LE(ExtensionType.TransferFeeAmount, 166)
    data.writeUInt16LE(8, 168)
    data.writeBigUInt64LE(id.equals(source) ? state.withheld : 0n, 170)
    return account(data)
  }
  const context = { slot: 101 }
  const rpc = new Connection('https://offline.invalid')
  rpc.getGenesisHash = async () => mainnetGenesis
  rpc.getAccountInfoAndContext = async (id) => ({ context, value: info(id) })
  rpc.getMultipleAccountsInfoAndContext = async (ids) => ({ context, value: ids.map(info) })
  rpc.getProgramAccounts = (async () => {
    if (state.scanFails) throw Error('Provider limit')
    return [{ pubkey: source, account: info(source)! }]
  }) as unknown as Connection['getProgramAccounts']
  rpc.getLatestBlockhashAndContext = async () => ({
    context,
    value: { blockhash, lastValidBlockHeight: 555 },
  })
  rpc.getFeeForMessage = async () => ({ context, value: 5000 })
  rpc.simulateTransaction = async () => ({
    context,
    value: {
      err: null,
      logs: [],
      accounts: [
        {
          lamports: 2200000,
          data: ['', 'base64'],
          executable: false,
          owner: TOKEN_2022_PROGRAM_ID.toString(),
        },
      ],
    },
  })
  rpc.sendRawTransaction = async (bytes) => {
    const tx = Transaction.from(bytes)
    if (!tx.verifySignatures()) throw Error('bad signature')
    state.sent++
    state.tx = tx
    return bs58.encode(tx.signature!)
  }
  rpc.getSignatureStatuses = async () => ({
    context,
    value: [
      state.confirmed ? { slot: 103, confirmations: 1, err: null, confirmationStatus: 'confirmed' } : null,
    ],
  })
  rpc.getBlockHeight = async () => 400
  rpc.getTransaction = (async () => {
    if (!state.tx) return null
    const message = state.tx.compileMessage()
    const accountIndex = message.accountKeys.findIndex((k) => k.equals(destination))
    const balance = (amount: string) => [
      { accountIndex, owner: creator, mint, uiTokenAmount: { amount, decimals: 6, uiAmount: null } },
    ]
    return {
      transaction: { message },
      meta: { err: null, preTokenBalances: balance('100'), postTokenBalances: balance('32000100') },
    }
  }) as Connection['getTransaction']
  return { rpc, token, state, receipt, destination, source, blockhash }
}
