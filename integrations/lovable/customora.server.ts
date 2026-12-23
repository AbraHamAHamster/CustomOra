// Place in src/lib on Lovable. Copy the compiled handler next to this module.
// @ts-ignore Compiled by scripts/edge.mjs and checked at its TypeScript source.
import { createHandler } from './customora-runtime.js'
export function serveLaunch(request: Request): Promise<Response> {
  // Read bindings per request. Never expose privileged settings via import.meta.env.
  return createHandler({ get: (key: string) => process.env[key] }, (work: Promise<void>) => {
    // Background polling is best effort. Browser status and Explore also reconcile.
    void work.catch(() => {})
  })(request)
}
