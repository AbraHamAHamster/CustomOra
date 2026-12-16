import { readFileSync } from 'node:fs'
import { checkMeteora } from '../src/chain/meteora'
import { checkRaydium } from '../src/chain/raydium'
import { initial, snapshot, curve, type Launch } from '../src/model'

const scenarios: Launch[] = process.argv[2]
  ? [JSON.parse(readFileSync(process.argv[2], 'utf8')).launch]
  : [
      initial,
      { ...initial, supply: 100 },
      { ...initial, supply: 100, lock: 70 },
      { ...initial, protocol: 'raydium' },
    ]
for (const d of scenarios) {
  try {
    const result = d.protocol === 'meteora' ? checkMeteora(d) : checkRaydium(d, snapshot)
    console.log(d.protocol, d.supply, d.lock, curve(d)?.start, result)
  } catch (error) {
    console.error(error)
    process.exitCode = 1
  }
}
