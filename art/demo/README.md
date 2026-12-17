# Making the walkthrough

The website uses the finished video in `public/demo`. This optional directory contains the production scripts for the [Ember demo](../../docs/demo). Run these commands in a separate checkout to avoid overwriting an edited video or captions.

## Requirements

Use Python 3.12 in a virtual environment with `pip install -r requirements.txt`, Chromium, FFmpeg 7 with libx264, and Blender 4.3 with Cycles. Install the Playwright browser with `python -m playwright install chromium` or set `CHROMIUM_PATH`. Use the repository's Node setup and keep `npm run preview -- --port 4173` running after a production build.

Render the [original token](../README.md) once. The following commands expect `../token.png` and `../logo.json`. Run them here in `art/demo`. Get `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the [Kokoro ONNX release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) and place both here. The narration uses a blend of two built-in synthetic voices. Model files stay outside Git.

## Render

```sh
cp ../logo.json .
blender -b --factory-startup --python-exit-code 1 -P animate.py
python capture.py
python voice.py
python timeline.py
python mix.py
python render.py poster
python render.py
python encode.py
python gallery.py
python verifyfilm.py ../../docs/demo/Customora.mp4
```

The screenshots come from a 1280 × 1580 CSS pixel Chromium viewport at 2× density. The capture steps set controls in the running app and wait for both SDK checks. The render adds the camera moves and pointer highlights. The [narration](../../docs/demo/narration.json) uses vertical bars for caption breaks. Music and transition sounds are synthesized in `mix.py`.

Check the final picture, narration and sound before replacing the poster or example plans. Copy `poster.jpg`, `meteoraplan.json` and `rayplan.json` to the corresponding paths in `public/demo` after review. Changing narration, screen layouts or Raydium's published parameters may require updated timing, ranges or crop coordinates in `film.py` and chapter offsets in `src/Home.tsx`. The scripts reuse existing shots, voice segments, coin frames and compressed clips. Use a fresh directory when changing those inputs.
