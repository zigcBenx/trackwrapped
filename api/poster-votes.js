import { sql } from '@vercel/postgres'

/*
 * Votes for the share-card designs: testers pick up to three favourites ("07", "13", "02").
 * POST saves one vote; GET returns the tally. No names or emails, just the picks.
 */

const DESIGNS = 28

function validPicks(picks) {
  if (!Array.isArray(picks) || picks.length < 1 || picks.length > 3) return null
  const clean = [...new Set(picks.map(String))]
  if (clean.length !== picks.length) return null
  return clean.every((p) => /^\d{2}$/.test(p) && Number(p) >= 1 && Number(p) <= DESIGNS) ? clean : null
}

async function ensureTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS wrap_poster_votes (
      id SERIAL PRIMARY KEY,
      athlete_id TEXT,
      picks TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `
}

export default async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      const { picks, athleteId } = req.body ?? {}
      const clean = validPicks(picks)
      if (!clean) return res.status(400).json({ error: 'Pick one to three designs' })
      const athlete = athleteId && /^\d{1,12}$/.test(String(athleteId)) ? String(athleteId) : null
      await ensureTable()
      await sql`INSERT INTO wrap_poster_votes (athlete_id, picks) VALUES (${athlete}, ${clean.join(',')})`
      return res.status(200).json({ success: true })
    }
    if (req.method === 'GET') {
      await ensureTable()
      const { rows } = await sql`SELECT picks FROM wrap_poster_votes`
      const tally = {}
      for (const row of rows) for (const pick of row.picks.split(',')) tally[pick] = (tally[pick] ?? 0) + 1
      return res.status(200).json({ voters: rows.length, tally })
    }
    return res.status(405).json({ error: 'Method not allowed' })
  } catch (error) {
    console.error('Poster votes failed:', error)
    return res.status(500).json({ error: 'Could not save your vote. Try again in a moment.' })
  }
}
