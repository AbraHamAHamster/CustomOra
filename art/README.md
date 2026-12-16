# Customora token

The website ships a transparent WebP still. The browser adds the stars, moving lights and orbital arcs separately in [Orbit.tsx](../src/Orbit.tsx). These steps are optional and only needed to re-render the token.

With Python 3 and svgpathtools, Blender 4.3 and ImageMagick installed, run these commands from this directory.

```sh
python3 sample_mark.py
blender --background --factory-startup --python-exit-code 1 --python render_coin.py
convert token.png -quality 91 ../public/customora-token.webp
```

The sampler expects the original 48 × 48 SVG coordinate system. The render defaults to 1120 × 1120 and 44 samples. For a quick test set `SIDE=256 SAMPLES=2` in the Blender command's environment.
