import { createFileRoute } from '@tanstack/react-router'

// The existing app root mounts the studio client and tracks history changes.
export const Route = createFileRoute('/token/$mint')({
  head: ({ params }) => ({
    meta: [
      { title: params.mint === 'demo' ? 'Ember · Token demo · Customora' : 'Token market · Customora' },
      {
        name: 'description',
        content:
          'Follow a Customora launch on Solana. Check price history, migration progress, vesting and trades.',
      },
      {
        property: 'og:title',
        content: params.mint === 'demo' ? 'Ember · Token demo' : 'Customora · Solana token market',
      },
      { name: 'robots', content: 'noindex,follow' },
    ],
  }),
  component: () => null,
})
