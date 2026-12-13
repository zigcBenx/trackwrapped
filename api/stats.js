import { sql } from '@vercel/postgres'
import { getAthlete } from './_lib/worldAthletics.js'

/*
 * GET            2025's view totals (the 2025 app)
 * GET ?season=2026  the 2026 home page: wraps played, athletes, countries, the most watched wraps, the
 *                   fastest reactions (each athlete's wrap's best) and the fastest nations off the blocks
 * POST {type: 'play', athleteId, discipline, device}   a wrap started → { id }
 * POST {type: 'reaction', id, device, reaction}         that play's reaction to the gun
 *
 * `device` is a random id the phone keeps, so "most watched" counts each phone once per athlete.
 * Names and countries come from World Athletics here, never from the client.
 * (One function for all of it: the plan allows 12, and this keeps the count there.)
 */

async function ensurePlays() {
  await sql`
    CREATE TABLE IF NOT EXISTS wrap_plays (
      id SERIAL PRIMARY KEY,
      athlete_id TEXT NOT NULL,
      athlete_name TEXT,
      country TEXT,
      discipline TEXT,
      device TEXT NOT NULL,
      reaction REAL,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `
}

const DEVICE = /^[A-Za-z0-9-]{8,64}$/
/** Faster than 0.100 is a false start; slower than this, they weren't really trying */
const REACTION_MIN = 0.1
const REACTION_MAX = 0.6

export default async function handler(req, res) {
  if (req.method === 'POST') return record(req, res)
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  if (req.query?.season === '2026') return home(res)
  return totals2025(res)
}

async function totals2025(res) {
  try {
    const uniqueAthletesResult = await sql`SELECT COUNT(*) as count FROM athlete_views`
    const totalViewsResult = await sql`SELECT SUM(views) as total FROM athlete_views`
    return res.status(200).json({
      success: true,
      uniqueAthletes: parseInt(uniqueAthletesResult.rows[0]?.count || 0),
      totalViews: parseInt(totalViewsResult.rows[0]?.total || 0),
    })
  } catch (error) {
    console.error('Error fetching stats:', error)
    return res.status(500).json({ error: 'Failed to fetch stats', details: error.message })
  }
}

async function home(res) {
  try {
    await ensurePlays()
    const [totals, watched, reactions, nations] = await Promise.all([
      sql`
        SELECT COUNT(*) AS plays, COUNT(DISTINCT athlete_id) AS athletes, COUNT(DISTINCT country) AS countries
        FROM wrap_plays
      `,
      sql`
        SELECT athlete_id, MAX(athlete_name) AS name, MAX(country) AS country, MAX(discipline) AS discipline,
          COUNT(DISTINCT device) AS views
        FROM wrap_plays
        GROUP BY athlete_id
        ORDER BY views DESC, MAX(created_at) DESC
        LIMIT 5
      `,
      // The best start anyone has had in each athlete's wrap
      sql`
        SELECT athlete_id, MAX(athlete_name) AS name, MAX(country) AS country, MAX(discipline) AS discipline,
          MIN(reaction) AS best
        FROM wrap_plays
        WHERE reaction BETWEEN ${REACTION_MIN} AND ${REACTION_MAX}
        GROUP BY athlete_id
        ORDER BY best ASC, MIN(created_at) ASC
        LIMIT 5
      `,
      sql`
        SELECT country, AVG(reaction) AS average, MIN(reaction) AS best, COUNT(*) AS starts
        FROM wrap_plays
        WHERE reaction BETWEEN ${REACTION_MIN} AND ${REACTION_MAX} AND country IS NOT NULL
        GROUP BY country
        HAVING COUNT(*) >= 3
        ORDER BY average ASC
        LIMIT 6
      `,
    ])
    const row = totals.rows[0] ?? {}
    // A minute fresh at the edge, so a busy day is one query a minute, not one per visitor
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300')
    return res.status(200).json({
      available: true,
      plays: Number(row.plays || 0),
      athletes: Number(row.athletes || 0),
      countries: Number(row.countries || 0),
      mostWatched: watched.rows.map((r) => ({
        id: Number(r.athlete_id),
        name: r.name,
        country: r.country,
        discipline: r.discipline,
        views: Number(r.views),
      })),
      reactions: reactions.rows.map((r) => ({
        id: Number(r.athlete_id),
        name: r.name,
        country: r.country,
        discipline: r.discipline,
        best: Number(r.best),
      })),
      nations: nations.rows.map((r) => ({
        country: r.country,
        average: Number(r.average),
        best: Number(r.best),
        starts: Number(r.starts),
      })),
    })
  } catch (error) {
    console.error('Home stats failed:', error)
    // The page just leaves the numbers out
    return res.status(200).json({ available: false })
  }
}

async function record(req, res) {
  const body = req.body ?? {}
  if (typeof body.device !== 'string' || !DEVICE.test(body.device)) return res.status(400).json({ error: 'Bad device' })
  try {
    await ensurePlays()
    if (body.type === 'play') {
      const athleteId = Number(body.athleteId)
      if (!Number.isInteger(athleteId) || athleteId <= 0) return res.status(400).json({ error: 'Bad athlete' })
      const discipline = typeof body.discipline === 'string' ? body.discipline.slice(0, 40) : null
      // The same phone replaying the same wrap within ten minutes is the same play
      const recent = await sql`
        SELECT id FROM wrap_plays
        WHERE athlete_id = ${String(athleteId)} AND device = ${body.device} AND created_at > NOW() - INTERVAL '10 minutes'
        ORDER BY id DESC LIMIT 1
      `
      if (recent.rows[0]) return res.status(200).json({ id: recent.rows[0].id })
      const athlete = await getAthlete(athleteId).catch(() => null)
      if (!athlete) return res.status(404).json({ error: 'Unknown athlete' })
      const inserted = await sql`
        INSERT INTO wrap_plays (athlete_id, athlete_name, country, discipline, device)
        VALUES (${String(athleteId)}, ${`${athlete.firstname} ${athlete.lastname}`}, ${athlete.country ?? null}, ${discipline}, ${body.device})
        RETURNING id
      `
      return res.status(200).json({ id: inserted.rows[0].id })
    }
    if (body.type === 'reaction') {
      const id = Number(body.id)
      const reaction = Number(body.reaction)
      if (!Number.isInteger(id) || !(reaction >= REACTION_MIN && reaction <= 2)) return res.status(400).json({ error: 'Bad reaction' })
      // Once per play, from the phone that started it, while it's still being played
      await sql`
        UPDATE wrap_plays SET reaction = ${reaction}
        WHERE id = ${id} AND device = ${body.device} AND reaction IS NULL AND created_at > NOW() - INTERVAL '30 minutes'
      `
      return res.status(200).json({ success: true })
    }
    return res.status(400).json({ error: 'Unknown type' })
  } catch (error) {
    console.error('Recording a play failed:', error)
    return res.status(500).json({ error: 'Not recorded' })
  }
}
