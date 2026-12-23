import { createFileRoute } from '@tanstack/react-router'
import { serveLaunch } from '../lib/customora.server'
export const Route = createFileRoute('/api/public/customora')({
  server: {
    handlers: {
      GET: ({ request }) => serveLaunch(request),
      POST: ({ request }) => serveLaunch(request),
    },
  },
})
