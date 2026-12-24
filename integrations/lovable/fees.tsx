import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/fees')({
  head: () => ({
    meta: [
      { title: 'Claim fees · Customora' },
      {
        name: 'description',
        content: 'Check and claim transfer fees for your Customora tokens on Solana.',
      },
    ],
  }),
  component: () => null,
})
