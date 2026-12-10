import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import vueDevTools from 'vite-plugin-vue-devtools'
import basicSsl from '@vitejs/plugin-basic-ssl'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueJsx(),
    vueDevTools(),
    // HTTPS=1 npm run dev: a self-signed certificate so phones on the network allow the camera and share sheet
    ...(process.env.HTTPS ? [basicSsl()] : []),
    {
      name: 'local-api-mock',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          // Serve the 2025 app for its client-side routes (same as the rewrite in vercel.json)
          if (req.url && /^\/2025(\/[^.]*)?$/.test(req.url.split('?')[0]!)) {
            req.url = '/2025/index.html'
          }

          if (req.url?.startsWith('/api/proxy-image')) {
            const urlParams = new URL(req.url, `http://${req.headers.host}`)
            const targetUrl = urlParams.searchParams.get('url')
            
            if (!targetUrl) {
              res.statusCode = 400
              res.end(JSON.stringify({ error: 'URL is required' }))
              return
            }

            try {
              const response = await fetch(targetUrl)
              if (!response.ok) {
                res.statusCode = response.status
                res.end(JSON.stringify({ error: 'Failed to fetch image' }))
                return
              }

              const contentType = response.headers.get('content-type')
              const arrayBuffer = await response.arrayBuffer()
              const buffer = Buffer.from(arrayBuffer)

              if (contentType) res.setHeader('Content-Type', contentType)
              res.setHeader('Access-Control-Allow-Origin', '*')
              res.setHeader('Cache-Control', 'public, max-age=86400')
              res.end(buffer)
            } catch (error) {
              console.error('Local proxy error:', error)
              res.statusCode = 500
              res.end(JSON.stringify({ error: 'Internal server error' }))
            }
            return
          }

          // The waitlist needs the Vercel database: locally it only logs and says yes
          if (req.url?.startsWith('/api/waitlist') && req.method === 'POST') {
            let body = ''
            for await (const chunk of req) body += chunk
            console.log('[waitlist] (local, not saved)', body)
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: true }))
            return
          }

          // The home page's numbers need the database: locally plays are logged, and the page shows
          // made-up sample numbers so its layout can be seen
          if (req.url?.startsWith('/api/stats')) {
            let body = ''
            for await (const chunk of req) body += chunk
            res.setHeader('Content-Type', 'application/json')
            if (req.method === 'POST') {
              console.log('[stats] (local, not saved)', body)
              res.end(JSON.stringify({ id: 1 }))
              return
            }
            res.end(
              JSON.stringify({
                available: true,
                plays: 12480,
                athletes: 6210,
                countries: 94,
                mostWatched: [
                  { id: 14666860, name: 'Kristjan ČEH', country: 'SLO', discipline: 'Discus Throw', views: 1840 },
                  { id: 14653717, name: 'Jakob INGEBRIGTSEN', country: 'NOR', discipline: '1500m', views: 1312 },
                  { id: 14739628, name: 'Yaroslava MAHUCHIKH', country: 'UKR', discipline: 'High Jump', views: 977 },
                  { id: 14759529, name: 'Žiga BENKO', country: 'SLO', discipline: '100m', views: 412 },
                  { id: 14974928, name: 'Emmanuel WANYONYI', country: 'KEN', discipline: '800m', views: 388 },
                ],
                nations: [
                  { country: 'JAM', average: 0.151, best: 0.112, starts: 420 },
                  { country: 'SLO', average: 0.158, best: 0.104, starts: 1310 },
                  { country: 'USA', average: 0.161, best: 0.108, starts: 880 },
                  { country: 'CRO', average: 0.166, best: 0.119, starts: 640 },
                  { country: 'KEN', average: 0.172, best: 0.121, starts: 300 },
                ],
              }),
            )
            return
          }

          // Design votes need the database too: locally they're logged, and the tally is empty
          if (req.url?.startsWith('/api/poster-votes')) {
            let body = ''
            for await (const chunk of req) body += chunk
            if (req.method === 'POST') console.log('[poster-votes] (local, not saved)', body)
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(req.method === 'POST' ? { success: true } : { voters: 0, tally: {} }))
            return
          }

          // The AI photo pack: the real generation (the key comes from .env.local), without the daily limits
          if (req.url?.startsWith('/api/pro-photo') && req.method === 'POST') {
            let body = ''
            for await (const chunk of req) body += chunk
            const { STYLE_NAMES, generate, inspect, validPhoto } = await import('./api/_lib/proPhoto.js')
            const apiKey = loadEnv('development', process.cwd(), '').OPENROUTER_API_KEY
            res.setHeader('Content-Type', 'application/json')
            const send = (status: number, payload: object) => {
              res.statusCode = status
              res.end(JSON.stringify(payload))
            }
            try {
              const { photo, face, style, discipline, inspect: inspecting } = JSON.parse(body || '{}')
              if (!apiKey) return send(503, { error: 'Pro photos aren’t switched on yet (OPENROUTER_API_KEY in .env.local).' })
              if (!validPhoto(photo) || (face != null && !validPhoto(face))) return send(400, { error: 'Bad request' })
              if (inspecting) return send(200, await inspect(photo, apiKey))
              if (!STYLE_NAMES.includes(style)) return send(400, { error: 'Bad request' })
              send(200, { image: await generate({ photo, face, style, discipline }, apiKey) })
            } catch (error) {
              const e = error as { status?: number; message?: string }
              send(e.status ?? 500, { error: e.message ?? 'Something went wrong.' })
            }
            return
          }

          // World Athletics data, same routing as the Vercel functions in /api
          if (req.url?.startsWith('/api/athletes') || req.url?.startsWith('/api/competitions')) {
            const { routeRequest } = await import('./api/_lib/worldAthletics.js')
            const url = new URL(req.url, `http://${req.headers.host}`)
            const { status, body } = await routeRequest(url.pathname, url.searchParams)
            res.statusCode = status
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(body))
            return
          }

          // Basic mock for /api/view and /api/stats to avoid errors locally
          if (req.url?.startsWith('/api/view') || req.url?.startsWith('/api/stats')) {
            res.setHeader('Content-Type', 'application/json')
            if (req.url.startsWith('/api/view') && req.method === 'GET') {
              // Return some dummy data so the leaderboard isn't empty locally
              res.end(JSON.stringify({ 
                success: true, 
                topAthletes: [
                  { athleteId: '14300261', views: 150, updatedAt: new Date().toISOString() },
                  { athleteId: '14474566', views: 120, updatedAt: new Date().toISOString() },
                  { athleteId: '14567432', views: 95, updatedAt: new Date().toISOString() }
                ] 
              }))
            } else if (req.url.startsWith('/api/stats')) {
              res.end(JSON.stringify({ success: true, uniqueAthletes: 42, totalViews: 1337 }))
            } else {
              res.end(JSON.stringify({ success: true }))
            }
            return
          }

          next()
        })
      }
    }
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    },
  },
  build: {
    rollupOptions: {
      // Each season is its own app: 2026 at /, the 2025 archive at /2025
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        wrapped2025: fileURLToPath(new URL('./2025/index.html', import.meta.url)),
      },
    },
  },
})
