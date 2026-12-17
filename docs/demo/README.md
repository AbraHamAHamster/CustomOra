# Ember walkthrough

[![Watch the Customora launch walkthrough](../../public/demo/poster.jpg)](https://github.com/AbraHamAHamster/CustomOra/raw/refs/heads/main/docs/demo/Customora.mp4)

[Full quality MP4](https://github.com/AbraHamAHamster/CustomOra/raw/refs/heads/main/docs/demo/Customora.mp4) · [Compact 1080p MP4](https://github.com/AbraHamAHamster/CustomOra/raw/refs/heads/main/docs/demo/Customora-compact.mp4) · [720p MP4](https://github.com/AbraHamAHamster/CustomOra/raw/refs/heads/main/public/demo/customora.mp4) · [English captions](Customora.srt)

A 105.6-second narrated demonstration recorded from the Customora simulator. The two 1080p downloads and the 720p player version all run at 30 frames per second with stereo AAC, chapter markers and an optional English subtitle track. The browser player also serves WebVTT captions. The animated diagrams illustrate the same formulas as the app.

## Follow along

| Time | What to watch |
| --- | --- |
| 0:00 | Can a supply of 100 start at the same valuation as a billion? |
| 0:06 | Browse the seven presets and open the launchpad comparison. |
| 0:13 | Check minimum supply and choose Meteora DBC. |
| 0:18 | Add the Ember name, EMBR symbol and [flame logo](ember.svg). |
| 0:23 | Switch to 100 tokens and watch the starting valuation stay at 25 SOL. |
| 0:37 | See how the standard preset divides 100 tokens between sales and liquidity. |
| 0:44 | Adjust early pricing and raise the migration target to 120 SOL. |
| 0:59 | Vest a quarter of the supply, then see the creator buy limit in action. |
| 1:13 | Check the Meteora plan, fees and modeled migration price. |
| 1:19 | Save a draft, restore the standard curve and select Raydium LaunchLab. |
| 1:25 | Resolve the minimum supply warning by switching to 1B. |
| 1:33 | Export a JSON plan without sending a transaction. |

## Inspect the two simulation plans

| | [Meteora DBC](../../public/demo/ember-meteora.json) | [Raydium LaunchLab](../../public/demo/ember-raydium.json) |
| --- | ---: | ---: |
| Token supply | 100 | 1,000,000,000 |
| Curve | Custom, early pricing −30 | Balanced |
| Sale / pool / vested | 60% / 15% / 25% | 80% / 20% / 0% |
| Migration target | 120 SOL | 80 SOL |
| Creator buy | 0.5 SOL | 0.5 SOL |

The supply comparison early in the video holds every other parameter constant. The final plans use different settings to demonstrate each platform. Raydium's SOL configuration required at least 10 million tokens at recording time. Recheck the current limits before using the example.

Run these checks from the repository root after `npm ci`.

```sh
npm run check -- public/demo/ember-meteora.json
npm run check -- public/demo/ember-raydium.json
```

Ember is a fictional example. These files record modeled values before fees. No mint was created and no funds moved.

## Stills

| [Supply and valuation](supply.jpg) | [Standard allocation](allocation.jpg) |
| --- | --- |
| ![Same valuation with different unit prices](supply.jpg) | ![80 tokens on the curve and 20 in the pool](allocation.jpg) |
| [Custom pricing](curve.jpg) | [Migration target](migration.jpg) |
| ![Early pricing control and live curve](curve.jpg) | ![Raising the target from 80 SOL to 120 SOL](migration.jpg) |
| [Meteora review](meteora.jpg) | [Raydium supply](raydium.jpg) |
| ![Reviewing the vesting and pool allocation](meteora.jpg) | ![One billion meets the minimum supply](raydium.jpg) |

## Production

The demo uses Customora's [3D token](../../art), original music and sound effects, synthetic English narration generated with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), and focused views of the app captured in Chromium. The numbers and downloads come from the actual simulator. The edit adds pointer movements, explanatory diagrams and highlights. [Narration script](narration.json)
