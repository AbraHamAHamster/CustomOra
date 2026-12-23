// Install in the TanStack app's src/routes directory. No credentials in token URLs.
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/t/$asset')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const asset = params.asset
        if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}\.(json|png)$/.test(asset))
          return new Response('Unknown token', { status: 404 })
        const url =
          import.meta.env.VITE_SUPABASE_URL + '/functions/v1/customora?action=profile&asset=' + asset
        const response = await fetch(url, {
          headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
          redirect: 'error',
        })
        if (!response.ok)
          return new Response('Token profile unavailable', { status: response.status === 404 ? 404 : 503 })
        return new Response(response.body, {
          headers: {
            'Content-Type': asset.endsWith('.json') ? 'application/json' : 'image/png',
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'public, max-age=86400',
            'Access-Control-Allow-Origin': '*',
          },
        })
      },
    },
  },
})
