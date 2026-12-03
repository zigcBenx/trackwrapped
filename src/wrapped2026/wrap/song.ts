import type { Song } from './posters/kit'
import { SUGGESTED_SONGS } from './spotify'

/*
 * The walk-out song, for its share card: the title and cover art from Spotify's public oEmbed (no
 * login, no keys; the player itself already loads from Spotify), the artist from our own list when
 * it's one of the suggestions. Looked up once per song; a card without the cover is still a card.
 */

const SONG_KEY = 'tw-spotify'
const KINDS: Record<string, string> = { playlist: 'Playlist', album: 'Album', artist: 'Artist', episode: 'Podcast', show: 'Podcast' }

/** The song picked in onboarding (a Spotify URI), or null for none */
export function chosenSong(): string | null {
  try {
    const value = localStorage.getItem(SONG_KEY)
    return value && value.startsWith('spotify:') ? value : null
  } catch {
    return null
  }
}

async function image(url: string) {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = url
  await img.decode()
  return img
}

const cache = new Map<string, Promise<Song | null>>()

async function lookUp(uri: string): Promise<Song | null> {
  const [, kind, id] = uri.split(':')
  if (!kind || !id) return null
  const suggested = SUGGESTED_SONGS.find((song) => song.uri === uri)
  let title = suggested?.title ?? ''
  let cover: Song['cover'] = null
  try {
    const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${kind}/${id}`)}`, { signal: AbortSignal.timeout(5000) })
    const json = (await res.json()) as { title?: string; thumbnail_url?: string }
    title ||= json.title ?? ''
    if (json.thumbnail_url) {
      // The 640px version of the cover when there is one (the oEmbed one is 300px)
      cover = await image(json.thumbnail_url.replace('ab67616d00001e02', 'ab67616d0000b273')).catch(() => image(json.thumbnail_url!))
    }
  } catch {
    // Offline or blocked: the title from our list if we have it, no cover
  }
  if (!title) return null
  return { title, artist: suggested?.artist ?? KINDS[kind] ?? '', cover }
}

/** The song's card details, or null if there's no song or nothing could be found */
export function songInfo(uri: string | null): Promise<Song | null> {
  if (!uri) return Promise.resolve(null)
  let found = cache.get(uri)
  if (!found) {
    found = lookUp(uri).catch(() => null)
    cache.set(uri, found)
  }
  return found
}
