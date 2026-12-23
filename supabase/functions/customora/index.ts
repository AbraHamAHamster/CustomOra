// Rebuild runtime.js with npm run build:edge. No secrets are bundled.
import { createHandler } from "./runtime.js";
declare const EdgeRuntime: { waitUntil(work: Promise<void>): void };
Deno.serve(createHandler(Deno.env, (work: Promise<void>) => EdgeRuntime.waitUntil(work)));
