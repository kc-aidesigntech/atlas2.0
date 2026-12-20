import { serveProcessor } from './handler.ts'

Deno.serve((request) => serveProcessor(request, (key) => Deno.env.get(key)))
