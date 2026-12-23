import { createFileRoute } from '@tanstack/react-router'
import { serveLaunch } from '../lib/customora.server'

export const Route = createFileRoute('/t/$asset')({
  server: {
    handlers: {
      GET: ({ params }) => {
        const asset = params.asset
        if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}\.(json|png)$/.test(asset))
          return new Response('Unknown token', { status: 404 })
        // Call the handler directly. No self-fetch and no credentials in token URLs.
        return serveLaunch(
          new Request('https://customora.fun/api/public/customora?action=profile&asset=' + asset),
        )
      },
    },
  },
})
