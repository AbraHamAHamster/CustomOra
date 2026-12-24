# Customora

[Open Customora](https://customora.fun) · [Launchpad](https://customora.fun/launchpad) · [Explore](https://customora.fun/explore) · [Image gallery](https://github.com/AbraHamAHamster/CustomOra/tree/image-pack) · [Download all 69 images](https://github.com/AbraHamAHamster/CustomOra/archive/refs/heads/image-pack.zip)

Design and launch Solana tokens on **Meteora DBC** or **Raydium LaunchLab**. Preview the curve, compare supply and vesting choices, and export a plan for free. The hosted launchpad supports wallet-approved mainnet transactions. A standalone build without a backend runs in simulation mode.

**Mainnet spends real SOL.** Check the domain, token details, account changes and cost in your wallet before each approval. Never share a seed phrase or send SOL to a sample address. No one can guarantee a stable price or a successful migration.

[Explore tokens](#explore-tokens) · [Token pages](#individual-token-pages) · [Watch the 1:46 walkthrough](#watch-the-demo) · [Run locally](#run-locally) · [Compare 100 tokens with 1B](#why-supply-scales)

![Four Meteora DBC presets beside four Raydium LaunchLab presets on the Customora homepage](docs/home.png)

## Choose a starting point

The [homepage](https://customora.fun) groups eight presets by launchpad. Meteora DBC appears on the left and Raydium LaunchLab on the right. On phones the groups stack. Each group starts with its standard launch and shows where liquidity goes after migration. Use **Compare** to check platform limits and vesting options.

The charts show the modeled price from the first sale to migration. Each chart has its own scale. The allocation percentages below each preset refer to total supply.

| Preset | Launchpad | Supply | Migration target | Sale / pool / vested |
| --- | --- | ---: | ---: | ---: |
| Standard | Meteora | 1B | 80 SOL | 80% / 20% / 0% |
| 100 tokens | Meteora | 100 | 80 SOL | 80% / 20% / 0% |
| Low float | Meteora | 1M | 100 SOL | 48% / 12% / 40% |
| Two-stage curve | Meteora | 10M | 120 SOL | 80% / 20% / 0% |
| LaunchLab standard | Raydium | 1B | 80 SOL | 80% / 20% / 0% |
| Gentle rise | Raydium | 100M | 60 SOL | 65% / 35% / 0% |
| Gradual unlock | Raydium | 100M | 100 SOL | 39% / 21% / 40% |
| Steep rise | Raydium | 1B | 150 SOL | 85% / 15% / 0% |

- Press **/** to search by preset, platform, supply or curve. Use **Sort** to order each group by supply, migration target, sale, pool or vested share. Stars save favorites in this browser.
- Choose **Customize** to open the preset in Launchpad. This keeps your token details, creator buy and mint suffix preference. Applying a preset replaces the launch settings and clears transfer tax and any transfer hook. Review the buy limit again after changing the curve.
- Under **How it works**, switch between **100** and **1B**. Watch the price per token change, then select **FDV** to compare the valuations at the same point on the curve.

Launchpad (`/launchpad`) starts with Standard. Direct links can select a platform with `?platform=meteora` or `?platform=raydium`. The studio checks Raydium’s current SOL limits when you select it. Returning through **Open launchpad** keeps your edits. Choose **Save draft** before reloading or closing the tab.

![Customora studio with a standard 80 SOL launch](docs/studio.png)

## Transfer tax

On Meteora, choose a **Transfer tax** below **Creator buy**. Use the percentage dropdown for exact 0.5% steps, or the slider for finer adjustments. All presets start at **0%**. A positive rate in steps of 0.01% up to **5%** creates a Token-2022 mint with an immutable rate. Turn off low float and hooks to use it. Raydium stays at 0% because the current [platform configuration](https://docs.raydium.io/products/launchlab/platform-config#token-2022-transfer-fee-authorities) cannot guarantee creator withdrawal with an immutable rate.

At 5%, sending 100 tokens credits 95 spendable tokens. Token-2022 withholds 5 on the receiving account. The creator can collect them in [Claim fees](https://customora.fun/fees). Customora does not automatically collect or convert them to SOL. Fees round up to the nearest 0.000001 token, which can consume a tiny transfer.

The same rate applies to each token transfer, including the creator buy, swaps and transfers after migration. Trading fees are separate. The creator buy minimum accounts for tax before applying slippage. The migration target is unchanged, but DAMM v2 receives fewer tokens and proportionally less SOL. For an 80 SOL target with 5% tax, about 75.848 SOL reaches the pool after the 0.2% protocol migration fee and the tax adjustment. The remaining SOL goes to the protocol. Review wallet and exchange support for Token-2022 before launching.

## Claim fees

Open [Claim fees](https://customora.fun/fees) and connect the original creator wallet. Only finalized Customora launches on Meteora with a positive transfer tax appear. The page checks the mint’s withdrawal authority and reads fees held on recipient accounts and on the mint. If the RPC cannot scan token accounts, only the mint balance is shown and a warning appears.

Select a token and choose **Review claim**. Check the mint, destination, amount, SOL network fee and any rent for a new receiving account. **Approve in wallet** requests one mainnet signature. Large balances are collected in batches of up to 16 accounts, largest first. Each batch needs its own approval. The same wallet receives the original token. Trading fees and liquidity rewards are separate.

The browser builds a restricted withdrawal locally. The server verifies the signed message independently and rechecks the fees before submission. If the response is interrupted, return with the same wallet in this browser. The page uses the saved transaction signature and claim details to check confirmation without resending. Check Solscan before retrying if the result is unclear.

## Explore tokens

**Explore tokens** (`/explore`) shows only Solana mainnet launches made through Customora on Meteora DBC or Raydium LaunchLab. Each listing requires a successful finalized pool transaction. Drafts, sample plans and tokens launched elsewhere stay out of Explore. An `ora` address ending or a matching ticker cannot establish who launched a token.

![Explore waiting for the first Customora launch](docs/explore.png)

Once there are launches, filter by venue, search by name, symbol or mint, and star up to 20 tokens on this device. Open a listing to see the full mint and its launch transaction on Solscan. A listing does not establish that a token is safe.

Explore checks [the live registry](https://customora.fun/api/public/customora?action=list) about every 20 seconds while visible. Jupiter only receives listed mint addresses for market data. It cannot add tokens or change the recorded name, launch time, supply or venue. A dash means a metric is unavailable. If the launch list is missing or invalid, the app shows an error and offers a retry.

## Individual token pages

[Open the interactive Ember example](https://customora.fun/token/demo) to try the chart, switch to the bonding curve or enter a sample amount. Ember uses simulated data and cannot trade. The demo never enters the live feed.

[![Ember sample token page with a candlestick chart and migration progress](https://raw.githubusercontent.com/AbraHamAHamster/CustomOra/image-pack/01-desktop/20-market-demo.png)](https://customora.fun/token/demo)

[Mobile view](https://github.com/AbraHamAHamster/CustomOra/blob/image-pack/02-mobile/20-market-demo.png) · [Bonding curve on desktop](https://github.com/AbraHamAHamster/CustomOra/blob/image-pack/01-desktop/21-market-curve.png) · [Bonding curve on mobile](https://github.com/AbraHamAHamster/CustomOra/blob/image-pack/02-mobile/21-market-curve.png)

Every finalized launch has a shareable `/token/<mint>` page. Select **View token page** after launching, or select a symbol in Explore. **Share** copies the page link. Creator websites, X profiles and Telegram channels are optional and supplied by the creator. Verify any destination before interacting with it.

- **Price and activity.** The page refreshes about every 20 seconds while visible. Jupiter supplies price, market cap, FDV, liquidity, 24-hour volume and holder count. GeckoTerminal supplies USD candles and trades for the selected pool. For newly launched tokens waiting for candles, the page groups observed SOL prices into intervals while the tab is open. These samples have no volume and can miss moves between observations.
- **Migration.** The server first checks for a finalized launch. It derives the pool address from that launch, checks the mainnet program and mint, then reads the quote reserve and threshold. The curve view models the original launch settings. A reached threshold can still mean migration is pending. After migration the price view follows the destination pool. The vesting panel describes the configured schedule.
- **Transactions.** This tab links to the original finalized launch and recent successful pool transactions on Solscan. The Trades tab lists indexed swaps separately.
- **Buy and sell.** Customora requests a Jupiter quote for the entered amount without sending a wallet address. A quote expires after 20 seconds. Review the pair, amount, fees and final execution price on Jupiter before signing there. New pools may have no route. If pool data is stale, migration is underway or the token has a Jupiter warning, the panel disables trading.

### Launch with a wallet

1. In **Launchpad**, add the name, symbol and logo. For a 100-token mint, choose Meteora. Select your migration target, sale share, optional vesting and creator buy. Turn off the `ora` ending in Advanced settings to skip the address search. Arbitrary transfer hooks are limited to simulation and export.
2. Select **Review launch**. Check the SDK result, then connect a Solana mainnet wallet that supports Wallet Standard message signing and transaction signing. Use a recent browser with Ed25519 Web Crypto and IndexedDB.
3. **Approve public upload** starts the optional vanity address search, then requests a free wallet signature for your token details and logo. They can stay public even if you stop here. Save a draft separately if needed.
4. Customora checks the transaction automatically. Review the estimated total for each step, including rent, any creator buy and network fees. The network fee includes a **0.00001 SOL priority fee per transaction**. The creator buy has a minimum output of 99% of the fee-adjusted quote, rounded down to base units. A wrapped SOL account may remain open after a buy.
5. **Launch token** opens the wallet for final approval. For a two-step Meteora launch, **Approve setup** creates the configuration first. Setup costs remain even if you stop or the pool fails. Network fees can apply on failure.
6. Wait for finalization, then choose **View token page**. If interrupted, reconnect the same wallet on the original device, browser profile and domain. Select the original launchpad and choose its **Resume** button. A confirmed setup stays in place. Check that the mint matches and approve only the remaining step. A pending signature is checked automatically. Clearing site data or removing the record can permanently prevent completion of that mint.

The app keeps recovery records separate for Meteora and Raydium and can resume records saved by earlier versions. The server checks the blockhash slot before submission and asks the verified RPC to retry delivery of the same signed transaction. If the RPC reply is lost, confirmation checks continue against that signature. An explicit preflight rejection needs a new check and a new wallet approval.

The browser generates the new mint and any Meteora configuration signer in a worker. Pending signer keys are non-extractable CryptoKeys stored locally in IndexedDB until the app observes completion or you explicitly remove the record. The connected wallet retains its own signing key. Keep this browser secure.

The server records its own exact transaction before submission. The browser separately rebuilds that transaction and checks the message before requesting wallet approval. The server checks signatures, message equality, blockhash lifetime and network before sending. It reserves the signature before broadcast and checks finality on subsequent status requests. Only a successful matching pool transaction on mainnet creates a receipt. Configuration alone cannot qualify. The [static registry](public/customora-launches.json) is for builds without a live service.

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

For a static deployment, serve `dist/` and rewrite `/fees`, `/launchpad`, `/explore` and `/token/*` to `/index.html` so direct links and reloads work.

Both the dev and production build commands compile the two SDK checks and the launch and fee verification workers into `public/sdk/`. Run the npm scripts when deploying. Calling Vite directly skips that step. Restart the dev server after changing a worker's SDK adapter.

```sh
npm test
npm run check
npm run test:launch
npm run test:market
npm run test:fees
npm run build:edge
npm run build
npm run preview
```

`npm run test:fees` exercises fee claims on desktop and mobile with a local wallet and in-memory transactions, including recovery after a dropped response.

`npm run test:launch` uses disposable keys, a private loopback Vite server and an in-memory Solana ledger. It exercises both venues, including recovery across a reload and a final listing. It never reaches a real wallet, RPC or Cloud deployment. `npm run test:market` intercepts requests and covers exact-mint routing, quote expiry, social links, stale market feeds and mobile layouts.

For a browser test, run `npm run dev -- --port 3000 --strictPort` and `npm run test:browser` in separate terminals. Install Chromium with `npx playwright install chromium` or set `CHROMIUM_PATH` to an installed Chromium executable. To test a production preview, set `STUDIO_URL=http://localhost:4173`. Set `CHECK_VANITY=1` for an optional probabilistic address search. It may take longer than the browser test timeout.

## Try a launch

1. Select **Meteora DBC**. Enter a name, symbol and optional logo. Try **100**, then **1B**. Change the chart metric from FDV to Price.
2. **Standard** uses 80% of the supply for sale, 20% for the pool and an 80 SOL target. The button restores the curve, threshold and lock settings while preserving identity, supply, creator buy and suffix. This is a Customora preset inspired by simple one-click launches. It has no Pump.fun integration.
3. Select **Custom** to set the sale share. On Meteora, change early pricing to split the curve into two constant-product ranges meeting halfway through the sale.
4. **Low float** vests part of the total supply. The remaining tokens divide between the bonding curve and the pool. The example uses a 30-day cliff after migration followed by 360 days of vesting. Meteora has twelve installments with any raw-unit remainder released at the cliff. Raydium models continuous release.
5. Enter a **creator buy** in SOL or leave it blank. The upper estimate assumes the whole amount enters reserves. Recheck the buy after changing another setting.
6. **Review launch** runs an SDK check. An incomplete identity can be exported as a design. The transaction builders require complete metadata. Drafts and their logos stay local until you authorize a public launch upload. An exported plan includes the logo and public launch details.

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
- Solana Base58 excludes uppercase O. A lowercase `ora` match takes about 195,112 attempts on average. `Custom` is valid but averages 38,068,692,544 attempts. The studio uses `ora` by default. Review generates a sample with a non-extractable Ed25519 key in a browser worker and discards it. The draft only saves the suffix preference. The transaction builders enforce the selected ending on a separately generated mint.

## Integration code

| File | Purpose |
| --- | --- |
| [src/Discover.tsx](src/Discover.tsx) and [src/presets.ts](src/presets.ts) | Search, favorites, sorting and eight presets grouped by launchpad |
| [src/Explore.tsx](src/Explore.tsx) and [src/tokenFeed.ts](src/tokenFeed.ts) | Customora launches, market data and watchlist |
| [src/Home.tsx](src/Home.tsx) | Launchpad comparison and interactive curve tutorial |
| [src/Orbit.tsx](src/Orbit.tsx) and [art](art) | Animated orbit, contour art and optional Blender source for the token |
| [src/model.ts](src/model.ts) | Supply math, creator caps, Raydium limits and integer plan amounts |
| [src/chain](src/chain) | SDK parameters, checks and unsigned transaction assembly |
| [src/vanity.ts](src/vanity.ts) | Cancellable Web Crypto mint signer search |
| [src/launchRegistry.ts](src/launchRegistry.ts) and [server/launches.ts](server/launches.ts) | Registry validation and server-side matching of finalized pool transactions |
| [src/Mainnet.tsx](src/Mainnet.tsx) and [src/launchWallet.ts](src/launchWallet.ts) | Approval, wallet signing and local recovery |
| [server/engine.ts](server/engine.ts) and [server/edge.ts](server/edge.ts) | Launch validation, simulation, submission and reconciliation |
| [server/pinata.ts](server/pinata.ts) | Token profiles stored in Cloud or pinned to IPFS |
| [integrations/lovable](integrations/lovable) | TanStack app routes and server adapter |
| [tests](tests) | Scaling, limits, SDK comparison, mock RPC and Pinata tests |

Use `npm run check -- path/to/plan.json` for a local SDK calculation. The command uses the saved Raydium limits. Never treat exported JSON as permission to sign.

### Hosting the launch service

- Apply [the SQL migrations](supabase/migrations) in order to the Cloud database. Both tables use row-level security. Browser roles have no direct access. The privileged API is server-only.
- The hosted TanStack app maps [the API route](integrations/lovable/api.public.customora.ts), [the metadata route](integrations/lovable/t.$asset.ts) [the fee route](integrations/lovable/fees.tsx) and [the market route](integrations/lovable/token.$mint.tsx) to `src/routes/`. Place [the server adapter](integrations/lovable/customora.server.ts) in `src/lib/`. Run `node scripts/edge.mjs src/lib/customora-runtime.js` to bundle the handler for this adapter and `node scripts/sdk.mjs` to update the browser workers. Regenerate the route tree and include the launch and fee stylesheets with the existing root styles. The Lovable entry exports App for browser-only mounting.
- The app detects Lovable's public Supabase URL or `VITE_CUSTOMORA_API=same-origin` and uses `/api/public/customora`. For a separate Supabase Edge deployment, `npm run build:edge` rebuilds the checked-in [function](supabase/functions/customora) from source. Set `VITE_CUSTOMORA_API=edge`, the public Supabase URL and publishable key for that client. Both hosts need working token routes on the permanent metadata domain.
- Keep `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the server environment. Optional server-only secrets are `SOLANA_RPC_URL` for a dedicated HTTPS mainnet node and `PINATA_JWT` for public IPFS uploads. Never use a Vite prefix for private credentials. A Pinata retrieval gateway cannot replace an upload JWT or a Solana node.
- Without a dedicated RPC, the service uses Solana’s rate-limited public mainnet endpoint with Allnodes PublicNode as a backup. Each node must confirm mainnet before use. The API never resends a signed transaction to another node on a timeout. A configured private RPC is used exclusively. Without Pinata, the app stores server-encoded PNGs and metadata in Cloud. Existing Cloud profiles depend on **customora.fun**, its database and the permanent `/t/<mint>.json` and `/t/<mint>.png` routes. Maintain backups and domain renewals even after enabling IPFS. New Pinata uploads use `ipfs://` URIs.
- Each upload needs a fresh signed intent. The database allows four claims per wallet per ten minutes and 120 site-wide per hour. Failed attempts can count. Monitor Cloud quotas, public content, RPC errors and storage use. Add platform-level request limits as traffic grows.
- Set the server variable `CUSTOMORA_PAUSED=true` to stop new preparations, quotes and submissions while leaving status checks, public profiles and Explore available. This cannot cancel anything already sent to Solana. Check [service status](https://customora.fun/api/public/customora?action=status) after changing settings. This reports configuration and does not guarantee RPC health.

### Verification and limitations

Run `npm audit --omit=dev` and review dependency changes before upgrades. The SDK tree currently reports advisories involving bigint-buffer, toml and stream-json. The deployed bundles use browser builds without native bigint bindings. Launch input is bounded JSON and raw image pixels. This project has no independent security audit. Test on a local validator before risking funds. Check protocol permissions, fees, migration and vesting independently. Mocked tests cannot establish actual wallet behavior or network availability.

### References

[Meteora curve design](https://docs.meteora.ag/core-products/dbc/universal-curve) · [Transfer hook rules](https://docs.meteora.ag/core-products/dbc/transfer-hook-pools) · [Meteora SDK examples](https://docs.meteora.ag/developer-guides/dbc/typescript-sdk/examples) · [Raydium global config](https://docs.raydium.io/products/launchlab/global-config) · [Raydium bonding curves](https://docs.raydium.io/products/launchlab/bonding-curve)

Customora is independent. The protocol icons identify integrations and come from the official Meteora and Raydium sites. The Customora mark is original.
