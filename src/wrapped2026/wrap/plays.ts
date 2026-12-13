/*
 * The numbers on the home page come from the wraps people play: each play is counted when the race
 * starts, and its reaction to the gun added once it's known. Nothing about the player is sent, only
 * a random id this phone keeps (so "most watched" counts each phone once) and which wrap it was.
 */

const DEVICE_KEY = 'tw-device'

/** randomUUID only exists on https (and localhost): elsewhere, random enough for a counter */
const randomId = () =>
  typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY)
    if (!id) {
      id = randomId()
      localStorage.setItem(DEVICE_KEY, id)
    }
    return id
  } catch {
    // Private mode: a fresh id each visit, counted as a new phone
    return randomId()
  }
}

async function post(body: Record<string, unknown>) {
  const response = await fetch('/api/stats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, device: deviceId() }),
    keepalive: true,
  })
  if (!response.ok) throw new Error(String(response.status))
  return response.json() as Promise<{ id?: number }>
}

/** A wrap started: resolves to the play's id (null when it wasn't recorded) */
export function recordPlay(athleteId: number, discipline: string): Promise<number | null> {
  return post({ type: 'play', athleteId, discipline })
    .then((answer) => answer.id ?? null)
    .catch(() => null)
}

export function recordReaction(play: Promise<number | null>, seconds: number) {
  void play.then((id) => (id ? post({ type: 'reaction', id, reaction: Number(seconds.toFixed(3)) }).catch(() => {}) : undefined))
}

export interface HomeStats {
  available: boolean
  plays?: number
  athletes?: number
  countries?: number
  mostWatched?: Array<{ id: number; name: string; country: string | null; discipline: string | null; views: number }>
  /** Each athlete's wrap's best reaction to the gun, fastest first */
  reactions?: Array<{ id: number; name: string; country: string | null; discipline: string | null; best: number }>
  nations?: Array<{ country: string; average: number; best: number; starts: number }>
}

export async function fetchHomeStats(): Promise<HomeStats> {
  try {
    const response = await fetch('/api/stats?season=2026')
    if (!response.ok) return { available: false }
    return (await response.json()) as HomeStats
  } catch {
    return { available: false }
  }
}
