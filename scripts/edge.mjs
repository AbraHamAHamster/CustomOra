// Bundle the same SDK versions as the client. No remote runtime modules or native bindings.
import { build } from 'esbuild'
await build({
  entryPoints: ['server/edge.ts'],
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  inject: ['scripts/shims.js'],
  define: { global: 'globalThis', 'process.env.NODE_ENV': '"production"' },
  outfile: 'supabase/functions/customora/runtime.js',
  minify: true,
  legalComments: 'eof',
})
