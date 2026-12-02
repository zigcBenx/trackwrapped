import { createHash } from 'node:crypto'
import { sql } from '@vercel/postgres'
import { STYLE_NAMES, generate, validPhoto } from './_lib/proPhoto.js'

/*
 * POST { photo, style, discipline } → { image }: one shot of the AI photo pack.
 *
 * Every shot costs real money (about $0.04), so before calling the AI this counts what's been made
 * today: a few packs per visitor (by a hash of their IP, never the IP itself) and a ceiling for
 * everyone, both adjustable with PRO_PHOTO_PER_VISITOR and PRO_PHOTO_PER_DAY.
 */

const PER_VISITOR = Number(process.env.PRO_PHOTO_PER_VISITOR) || 16
const PER_DAY = Number(process.env.PRO_PHOTO_PER_DAY) || 400

/** Only our own pages may ask (a browser can't fake this; it's a speed bump for anything else) */
function allowedOrigin(origin) {
  if (!origin) return false
  try {
    const host = new URL(origin).hostname
    return host === 'trackwrapped.com' || host.endsWith('.trackwrapped.com') || host.endsWith('.vercel.app') || host === 'localhost'
  } catch {
    return false
  }
}

async function ensureTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS wrap_pro_photos (
      id SERIAL PRIMARY KEY,
      visitor TEXT NOT NULL,
      style TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  if (!allowedOrigin(req.headers.origin)) return res.status(403).json({ error: 'Not allowed' })
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) return res.status(503).json({ error: 'Pro photos aren’t switched on yet.' })

  const { photo, style, discipline } = req.body ?? {}
  if (!STYLE_NAMES.includes(style)) return res.status(400).json({ error: 'Unknown style' })
  if (!validPhoto(photo)) return res.status(400).json({ error: 'That photo didn’t come through. Try another one.' })
  const event = typeof discipline === 'string' ? discipline.slice(0, 40) : ''

  const ip = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || 'unknown'
  const visitor = createHash('sha256').update(`trackwrapped-pro:${ip}`).digest('hex').slice(0, 24)
  try {
    await ensureTable()
    const { rows } = await sql`
      SELECT COUNT(*) FILTER (WHERE visitor = ${visitor}) AS mine, COUNT(*) AS everyone
      FROM wrap_pro_photos WHERE created_at > NOW() - INTERVAL '1 day'
    `
    if (Number(rows[0]?.mine) >= PER_VISITOR) return res.status(429).json({ error: 'That’s today’s packs. Come back tomorrow for more.' })
    if (Number(rows[0]?.everyone) >= PER_DAY) return res.status(429).json({ error: 'Pro photos are sold out for today. Try again tomorrow.' })
    await sql`INSERT INTO wrap_pro_photos (visitor, style) VALUES (${visitor}, ${style})`
  } catch (error) {
    // No counting, no spending: if the database is down, so is the pack
    console.error('Pro photo limit check failed:', error)
    return res.status(503).json({ error: 'Pro photos are resting. Try again in a moment.' })
  }

  try {
    const image = await generate({ photo, style, discipline: event }, apiKey)
    return res.status(200).json({ image })
  } catch (error) {
    return res.status(error.status ?? 500).json({ error: error.message ?? 'Something went wrong.' })
  }
}
