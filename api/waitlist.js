import { sql } from '@vercel/postgres'

/*
 * Two lists, one function (the plan allows twelve):
 *   - "Tell me when my discipline's wrap is ready": one row per email and discipline, only used to
 *     send that one notification.
 *   - kind 'deck': the email that opens the rest of the cards at the end of a wrap. One row per email.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { email, athleteId, discipline, kind } = req.body ?? {}
  if (typeof email !== 'string' || !EMAIL.test(email.trim()) || email.length > 254) {
    return res.status(400).json({ error: 'Invalid email' })
  }
  if (kind === 'deck') return saveDeckEmail(res, email, athleteId, discipline)
  if (typeof discipline !== 'string' || !discipline.trim() || discipline.length > 80) {
    return res.status(400).json({ error: 'Missing discipline' })
  }

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS wrap_waitlist (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL,
        discipline TEXT NOT NULL,
        athlete_id TEXT,
        created_at TIMESTAMP DEFAULT NOW(),
        UNIQUE (email, discipline)
      )
    `
    // Signing up twice for the same discipline is fine: they're already on the list
    await sql`
      INSERT INTO wrap_waitlist (email, discipline, athlete_id)
      VALUES (${email.trim().toLowerCase()}, ${discipline.trim()}, ${athleteId ? String(athleteId) : null})
      ON CONFLICT (email, discipline) DO NOTHING
    `
    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Waitlist signup failed:', error)
    return res.status(500).json({ error: 'Could not save your email. Try again in a moment.' })
  }
}

async function saveDeckEmail(res, email, athleteId, discipline) {
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS wrap_emails (
        id SERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        athlete_id TEXT,
        discipline TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `
    // Unwrapping a friend's season with the same email again is fine: the first row stays
    await sql`
      INSERT INTO wrap_emails (email, athlete_id, discipline)
      VALUES (
        ${email.trim().toLowerCase()},
        ${athleteId ? String(athleteId).slice(0, 40) : null},
        ${typeof discipline === 'string' ? discipline.trim().slice(0, 80) : null}
      )
      ON CONFLICT (email) DO NOTHING
    `
    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Deck email failed:', error)
    return res.status(500).json({ error: 'Could not save your email.' })
  }
}
