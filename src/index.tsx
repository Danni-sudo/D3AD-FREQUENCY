import { Hono } from 'hono'

type Bindings = { ASSETS: { fetch: (req: Request) => Promise<Response> } }

// Dead Frequency is a static Three.js game (public/index.html + public/static/game.js).
// This Worker exposes lightweight API routes and hands every other request
// to the static asset layer, so index.html and /static/* are served from dist/.
const app = new Hono<{ Bindings: Bindings }>()

app.get('/api/health', (c) => {
  return c.json({ ok: true, game: 'Dead Frequency', chapter: 1 })
})

app.notFound((c) => c.env.ASSETS.fetch(c.req.raw))

export default app
