// Load only the selected SDK, in a worker, when a launch is reviewed.
import { build } from 'esbuild'
for (const [id, check] of [
  ['meteora', 'checkMeteora'],
  ['raydium', 'checkRaydium'],
]) {
  await build({
    stdin: {
      contents: `import {${check}} from './src/chain/${id}';
      self.onmessage=({data})=>{
        try { self.postMessage({result:${check}(data.draft,data.limits)}) }
        catch(e){self.postMessage({error:e.message || 'SDK validation failed'})}
      }`,
      resolveDir: process.cwd(),
    },
    platform: 'browser',
    bundle: true,
    format: 'iife',
    target: 'es2022',
    minify: true,
    inject: ['scripts/shims.js'],
    define: { global: 'globalThis', 'process.env.NODE_ENV': '"production"' },
    outfile: 'public/sdk/' + id + '.js',
    legalComments: 'linked',
  })
}

await build({
  entryPoints: ['src/chain/verify.worker.ts'],
  resolveExtensions: ['.ts', '.tsx', '.js', '.json', '.mjs'],
  platform: 'browser',
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  inject: ['scripts/shims.js'],
  define: { global: 'globalThis', 'process.env.NODE_ENV': '"production"' },
  outfile: 'public/sdk/live.js',
  legalComments: 'eof',
})

// Isolate the SPL-only claim builder from the launch SDK and the main UI.
await build({
  entryPoints: ['src/chain/fees.worker.ts'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  minify: true,
  inject: ['scripts/shims.js'],
  define: { global: 'globalThis', 'process.env.NODE_ENV': '"production"' },
  outfile: 'public/sdk/fees.js',
  legalComments: 'eof',
})
