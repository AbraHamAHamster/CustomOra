# Customora

Design a Solana token launch on **Meteora DBC** or **Raydium LaunchLab**. Pick a preset, adjust the curve and see how many tokens go to buyers, the liquidity pool and vesting. Review the result with the platform SDK and export a JSON plan.

**Simulation only.** The browser can connect to a wallet for its public address. It never requests a signature, accepts a private key or broadcasts a transaction. Never send funds to a sample address.

[Explore tokens](#explore-tokens) · [Watch the 1:46 walkthrough](#watch-the-demo) · [Run locally](#run-locally) · [Compare 100 tokens with 1B](#why-supply-scales)

![Customora dashboard with seven launch presets and an interactive Meteora example](docs/home.png)

## Choose a starting point

Home (`/`) shows seven simulated launches. Each mini chart traces the modeled price from the first sale to migration, scaled to fit its row. Use **Compare** to see which launchpad supports your setup.

| Preset | Launchpad | Supply | Migration target | Sale / pool / vested |
| --- | --- | ---: | ---: | ---: |
| Standard | Meteora | 1B | 80 SOL | 80% / 20% / 0% |
| Gentle rise | Raydium | 100M | 60 SOL | 65% / 35% / 0% |
| 100 tokens | Meteora | 100 | 80 SOL | 80% / 20% / 0% |
| Low float | Meteora | 1M | 100 SOL | 48% / 12% / 40% |
| Steep rise | Raydium | 1B | 150 SOL | 85% / 15% / 0% |
| Two-stage curve | Meteora | 10M | 120 SOL | 80% / 20% / 0% |
| LaunchLab standard | Raydium | 1B | 80 SOL | 80% / 20% / 0% |

- Press **/** to search by preset, platform, supply or curve. Sort by a column heading or the sort menu on mobile. Stars save favorites in this browser.
- Choose **Customize** to open the preset in Launchpad. This keeps your token details, creator buy and mint suffix preference. Applying a preset replaces the launch settings and clears any transfer hook. Review the buy limit again after changing the curve.
- Under **How it works**, switch between **100** and **1B**. Watch the price per token change, then select **FDV** to compare the valuations at the same point on the curve.

Launchpad (`/launchpad`) starts with Standard. Direct links can select a platform with `?platform=meteora` or `?platform=raydium`. The studio checks Raydium’s current SOL limits when you select it. Returning through **Open launchpad** keeps your edits. Choose **Save draft** before reloading or closing the tab.

![Customora studio with a standard 80 SOL launch](docs/studio.png)

## Explore tokens

**Explore tokens** (`/explore`) shows only Solana mainnet launches made through Customora on Meteora DBC or Raydium LaunchLab. The studio currently runs simulations, so the list starts empty. Drafts, sample plans and tokens launched elsewhere stay out of Explore. An `ora` address ending or a matching ticker cannot establish who launched a token.

![Explore waiting for the first Customora launch](docs/explore.png)

Once there are launches, filter by venue, search by name, symbol or mint, and star up to 20 tokens on this device. Open a listing to see the full mint and its launch transaction on Solscan. A listing does not establish that a token is safe.

Explore checks [Customora’s launch list](public/customora-launches.json) about every 20 seconds while visible. Jupiter only receives listed mint addresses for market data. It cannot add tokens or change the recorded name, launch time, supply or venue. A dash means a metric is unavailable. If the launch list is missing or invalid, the app shows an error and offers a retry.

### Connecting live launches

The checked-in JSON file is a read-only starting point. The browser validates its structure and trusts Customora to publish only verified records. Automatic publication is not active. When the production launch service is ready, it should serve the same JSON format at `/customora-launches.json` from its own records.

1. Call [prepareTrackedLaunch](server/launches.ts) on the server, then save the pending record privately before wallet approval. It binds the mint and launch settings to the exact pool creation message. Rebuild the record if the blockhash expires or the transaction changes.
2. After submission, load the original server record. Pass it and the pool transaction signature to `finalizedLaunch`. The helper checks the mainnet genesis hash, finalized status, successful execution, signature and full transaction message against the server’s preparation. A Meteora config transaction alone cannot qualify.
3. Store only the returned public receipt in the launch list, with unique mint and signature constraints. Never accept pending records or public receipts supplied by a browser. There is no public write endpoint.

## Watch the demo

[![Customora walkthrough, a Solana launch simulator for Meteora and Raydium](public/demo/poster.jpg)](https://github.com/AbraHamAHamster/CustomOra/raw/refs/heads/main/docs/demo/Customora.mp4)

The 1 minute 46 second walkthrough follows Ember from its first settings to an exported launch plan. It compares 100 tokens with a billion, shows how the creator buy limit works, and runs both SDK checks.

[Download MP4](https://github.com/AbraHamAHamster/CustomOra/raw/refs/heads/main/docs/demo/Customora.mp4) · [Chapters, stills and sample plans](docs/demo) · [English captions](docs/demo/Customora.srt)

Click **Watch demo** on the homepage or open `/?demo=1` to use the built-in player. Select a chapter to jump to its controls. Choose **Try the controls** for the interactive example.

## Run locally

Use Node.js 22.12+ or 24 and npm. The studio needs no secrets. The dev server defaults to `http://localhost:3000`.

```sh
npm ci
npm run dev
```

For a static deployment, serve `dist/` and rewrite `/launchpad` and `/explore` to `/index.html` so direct links and reloads work.

Both the dev and production build commands compile the two SDK workers into `public/sdk/`. Run the npm scripts when deploying. Calling Vite directly skips that step. Restart the dev server after changing a worker's SDK adapter.

```sh
npm test
npm run check
npm run build
npm run preview
```

For a browser test, run `npm run dev -- --port 3000 --strictPort` and `npm run test:browser` in separate terminals. Install Chromium with `npx playwright install chromium` or set `CHROMIUM_PATH` to an installed Chromium executable. To test a production preview, set `STUDIO_URL=http://localhost:4173`. Set `CHECK_VANITY=1` for an optional probabilistic address search. It may take longer than the browser test timeout.

## Try a launch

1. Select **Meteora DBC**. Enter a name, symbol and optional logo. Try **100**, then **1B**. Change the chart metric from FDV to Price.
2. **Standard** uses 80% of the supply for sale, 20% for the pool and an 80 SOL target. The button restores the curve, threshold and lock settings while preserving identity, supply, creator buy and suffix. This is a Customora preset inspired by simple one-click launches. It has no Pump.fun integration.
3. Select **Custom** to set the sale share. On Meteora, change early pricing to split the curve into two constant-product ranges meeting halfway through the sale.
4. **Low float** vests part of the total supply. The remaining tokens divide between the bonding curve and the pool. The example uses a 30-day cliff after migration followed by 360 days of vesting. Meteora has twelve installments with any raw-unit remainder released at the cliff. Raydium models continuous release.
5. Enter a **creator buy** in SOL or leave it blank. The upper estimate assumes the whole amount enters reserves. Recheck the buy after changing another setting.
6. **Review launch** runs an SDK check. An incomplete identity can be exported as a design. The transaction builders require complete metadata. Drafts and logos are local to this browser. An exported plan includes the logo and public launch details.

## Why supply scales

FDV equals the price per token times total supply. The simulation works in percentages of the total. Six decimal places give 100 million transferable base units for a 100-token mint. The table uses the standard curve without fees.

| Total supply | Sold by migration | Pool tokens | First price in SOL | Final price in SOL | FDV path in SOL |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 80 | 20 | 0.25 | 4 | 25 → 400 |
| 1,000,000,000 | 800,000,000 | 200,000,000 | 0.000000025 | 0.0000004 | 25 → 400 |

For a constant-product range, let `s` be percentage points sold. With virtual reserves `x` and `y`, the net quote reserve is `y s / (x - s)`. We solve for the virtual reserves at the chosen target so the final spot price matches the pool ratio. The two-range model integrates both ranges to the same target. The Meteora SDK reserves a small rounding allowance for two-range configurations, approximately 0.00001% of supply. The chart and split are estimates. Actual protocol rounding, fees and minimum trade sizes can differ, especially at small supplies.

## Limits and assumptions

- The studio accepts 100 to 1 trillion whole tokens, a 30–250 SOL target, 60–85% of unlocked supply for sale, at most 70% vested and at most a 50× modeled price range. These are starter defaults chosen for this project. They can be tightened after testing.
- The first purchase is capped by the smaller of 5% of unlocked supply and a 20% modeled increase in the spot price. The bound is rounded down to lamports. The checks run at plan export and again before transaction construction. The open-source client cannot enforce behavior on external clients or later trades. Liquidity, demand, successful migration and price stability are never guaranteed.
- Meteora uses DAMM v2, 1% static curve trading fee, 0.25% pool fee, the full configurable fee share to the creator, no optional migration fee and 100% permanent LP lock in the template. Protocol charges still apply. Transfer-hook drafts use Token-2022. DBC revokes the hook at curve completion. Arbitrary hook execution stays blocked in the transaction builder.
- Raydium uses the wrapped SOL constant-product configuration and CPMM. The app fetches [published limits](https://launch-mint-v1.raydium.io/main/configs) and labels a saved fallback. The snapshot requires 10 million tokens and a 24 SOL target, with at least 15% for migration. Customora uses its own higher target floor. The unsigned builder reads the global and platform accounts again and rejects restricted configurations.
- Solana Base58 excludes uppercase O. A lowercase `ora` match takes about 195,112 attempts on average. `Custom` is valid but averages 38,068,692,544 attempts. The studio uses `ora` by default. Review generates a sample with a non-extractable Ed25519 key in a browser worker and discards it. Only the suffix preference is saved. The transaction builders enforce the selected ending on a separately generated mint.

## Integration code

| File | Purpose |
| --- | --- |
| [src/Discover.tsx](src/Discover.tsx) and [src/presets.ts](src/presets.ts) | Search, favorites, sortable curve previews and the seven starting configurations |
| [src/Explore.tsx](src/Explore.tsx) and [src/tokenFeed.ts](src/tokenFeed.ts) | Customora launches, market data and watchlist |
| [src/Home.tsx](src/Home.tsx) | Launchpad comparison and interactive curve tutorial |
| [src/Orbit.tsx](src/Orbit.tsx) and [art](art) | Animated orbit, contour art and optional Blender source for the token |
| [src/model.ts](src/model.ts) | Supply math, creator caps, Raydium limits and integer plan amounts |
| [src/chain](src/chain) | SDK parameters, checks and unsigned transaction assembly |
| [src/vanity.ts](src/vanity.ts) | Cancellable Web Crypto mint signer search |
| [src/launchRegistry.ts](src/launchRegistry.ts) and [server/launches.ts](server/launches.ts) | Registry validation and server-side matching of finalized pool transactions |
| [server/pinata.ts](server/pinata.ts) | Server-only public IPFS upload helper for Pinata v3 |
| [tests](tests) | Scaling, limits, SDK comparison, mock RPC and Pinata tests |

Use `npm run check -- path/to/plan.json` for a local SDK calculation. The command uses the saved Raydium limits. Never treat exported JSON as permission to sign.

### RPC and uploads

Explore reads the same-origin registry without credentials. With an empty registry, it makes no third-party market requests. The studio prepares unsigned instructions. A real launch flow will need a reliable Solana RPC connection for current accounts, simulation, submission and confirmation. Keep any credentialed RPC URL in a server secret and expose only the operations the app needs through a rate-limited backend. Pinata handles public logo and metadata uploads separately.

### Before testing with funds

1. Review dependencies and rerun `npm audit --omit=dev`. At development time npm reported advisories through the Solana SDK dependency tree involving bigint-buffer, toml and stream-json. Assess deployed code paths and compatible upgrades before enabling real transactions.
2. Test on a local validator with the matching programs or on supported devnet deployments. The Raydium builder currently targets mainnet account addresses. Verify program IDs, platform permissions, vesting beneficiary records, actual fee splits, locked LP ownership and post-migration balances. The automated tests use mocked RPC accounts.
3. Require authenticated, rate-limited uploads in a Lovable Cloud server function. Re-decode images server-side, validate metadata and request consent before permanent public uploads. Store a least-privilege `PINATA_JWT` in server secrets only. Keep it out of Git and any `VITE_*` variable. A private retrieval gateway is separate from the upload credential. No public upload route is enabled.
4. Retain the new mint signer locally only for the transaction flow. A custom hook needs a reviewed on-chain program and explicit remaining-account policy. Recompute fees and minimum output from the current pool state. The unsigned builders require a positive minimum output on buys. The Raydium builder assumes an existing funded WSOL account.
5. Simulate all instructions with fresh blockhashes. Check transaction size, fees, accounts, authorities and expected deltas before enabling explicit wallet approval. Handle partial failure of the separate Meteora config and pool transactions. Implement confirmation and recovery before enabling live submissions.

### References

[Meteora curve design](https://docs.meteora.ag/core-products/dbc/universal-curve) · [Transfer hook rules](https://docs.meteora.ag/core-products/dbc/transfer-hook-pools) · [Meteora SDK examples](https://docs.meteora.ag/developer-guides/dbc/typescript-sdk/examples) · [Raydium global config](https://docs.raydium.io/products/launchlab/global-config) · [Raydium bonding curves](https://docs.raydium.io/products/launchlab/bonding-curve)

Customora is independent. The protocol icons identify integrations and come from the official Meteora and Raydium sites. The Customora mark is original.
