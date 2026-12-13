/*
 * The whole site behind a PIN, checked on Vercel's edge before any page, script or API answers.
 * The PIN is SITE_PIN from Vercel's environment variables if set, otherwise the one below. The right
 * PIN sets a cookie for 30 days; changing the PIN logs everyone out. Local dev (vite) doesn't run this.
 */

export const config = { matcher: '/(.*)' }

const COOKIE = 'tw-unlock'
const DAYS = 30
/** Reachable without the PIN: link previews and Vercel's own scripts */
const OPEN = [/^\/og-image\.(?:png|jpg)$/, /^\/favicon\.ico$/, /^\/wrappedico\.ico$/, /^\/_vercel\//]

const pass = () => new Response(null, { headers: { 'x-middleware-next': '1' } })

async function tokenFor(pin) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`trackwrapped-unlock:${pin}`))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function cookie(request, name) {
  const header = request.headers.get('cookie') || ''
  const match = header.split(/;\s*/).find((part) => part.startsWith(`${name}=`))
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null
}

/** Only back to a page on this site */
function safeNext(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : '/'
}

const escape = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

function lockPage(next, wrong) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>TrackWrapped</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; background: #000; color: #fff;
    font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; padding: 16px; }
  form { width: 100%; max-width: 320px; display: grid; gap: 14px; text-align: center; }
  h1 { margin: 0 0 6px; font-size: 26px; font-weight: 900; letter-spacing: 0.02em; }
  h1 span { color: #b6ff3b; }
  p { margin: 0; color: rgba(255,255,255,0.6); font-size: 14px; }
  input { width: 100%; padding: 16px; border-radius: 14px; border: 1px solid rgba(255,255,255,0.18);
    background: #0b0b0b; color: #fff; font-size: 24px; text-align: center; letter-spacing: 0.4em; outline: none; }
  input:focus { border-color: #b6ff3b; }
  button { padding: 15px; border: 0; border-radius: 999px; background: #b6ff3b; color: #000;
    font-size: 15px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; cursor: pointer; }
  .wrong { color: #ff5a5a; }
</style>
</head>
<body>
<form method="post" action="/__unlock">
  <h1>TRACK<span>WRAPPED</span></h1>
  <p${wrong ? ' class="wrong"' : ''}>${wrong ? 'Wrong PIN, try again' : 'Enter the PIN to continue'}</p>
  <input name="pin" type="password" inputmode="numeric" autocomplete="off" autofocus required aria-label="PIN" />
  <input type="hidden" name="next" value="${escape(next)}" />
  <button type="submit">Unlock</button>
</form>
</body>
</html>`
  return new Response(html, {
    status: wrong ? 401 : 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  })
}

export default async function middleware(request) {
  const pin = process.env.SITE_PIN || '7856'
  if (!pin) return pass()

  const url = new URL(request.url)
  if (OPEN.some((re) => re.test(url.pathname))) return pass()

  const token = await tokenFor(pin)

  if (url.pathname === '/__unlock' && request.method === 'POST') {
    const form = await request.formData().catch(() => null)
    const tried = String(form?.get('pin') ?? '').trim()
    const next = safeNext(form?.get('next'))
    if (tried && (await tokenFor(tried)) === token) {
      return new Response(null, {
        status: 303,
        headers: {
          location: next,
          'set-cookie': `${COOKIE}=${token}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`,
          'cache-control': 'no-store',
        },
      })
    }
    // A pause on every wrong guess, so guessing the PIN takes forever
    await new Promise((resolve) => setTimeout(resolve, 1200))
    return lockPage(next, true)
  }

  if (cookie(request, COOKIE) === token) return pass()

  if (url.pathname.startsWith('/api/')) {
    return new Response(JSON.stringify({ error: 'locked' }), {
      status: 401,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    })
  }
  return lockPage(safeNext(url.pathname + url.search), false)
}
