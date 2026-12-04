/*
 * Spotify's embed player, driven by its iFrame API. No login or app keys: whoever is signed in to
 * Spotify in this browser hears full songs, everyone else 30-second previews. The script is only
 * fetched when the player asks for a soundtrack, so visitors who don't aren't sent to Spotify at all.
 */

export interface SpotifyController {
  loadUri(uri: string): void
  play(): void
  pause(): void
  resume(): void
  togglePlay(): void
  destroy(): void
  addListener(event: 'ready', callback: () => void): void
  addListener(event: 'playback_update', callback: (event: { data: SpotifyPlayback }) => void): void
}

export interface SpotifyPlayback {
  isPaused: boolean
  isBuffering: boolean
  /** Milliseconds */
  position: number
  duration: number
}

interface SpotifyIFrameApi {
  createController(
    element: HTMLElement,
    options: { uri: string; width?: string | number; height?: string | number },
    callback: (controller: SpotifyController) => void,
  ): void
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyIFrameApi) => void
  }
}

/** Spotify's own "Beast Mode" workout playlist until the player picks something */
export const DEFAULT_SOUNDTRACK = 'spotify:playlist:37i9dQZF1DX76Wlfdnj7AP'

let api: Promise<SpotifyIFrameApi> | null = null

export function loadSpotifyApi() {
  api ??= new Promise<SpotifyIFrameApi>((resolve, reject) => {
    window.onSpotifyIframeApiReady = resolve
    const script = document.createElement('script')
    script.src = 'https://open.spotify.com/embed/iframe-api/v1'
    script.async = true
    script.onerror = () => {
      api = null
      reject(new Error('Spotify could not be reached'))
    }
    document.head.append(script)
  })
  return api
}

export async function createSpotifyPlayer(element: HTMLElement, uri: string) {
  const iframeApi = await loadSpotifyApi()
  return new Promise<SpotifyController>((resolve) =>
    // The compact player: title, artist and a play button in 80px
    iframeApi.createController(element, { uri, width: '100%', height: 80 }, resolve),
  )
}

const KINDS = ['track', 'album', 'playlist', 'artist', 'episode', 'show']

/**
 * A Spotify URI from anything the share sheet gives you:
 * open.spotify.com/(intl-xx/)track/ID?si=…, spotify:track:ID, or a bare embed link.
 * Short spotify.link URLs can't be resolved from the browser, so they return null.
 */
export function parseSpotifyLink(text: string): string | null {
  const value = text.trim()
  const uri = /^spotify:([a-z]+):([A-Za-z0-9]{22})$/.exec(value)
  if (uri && KINDS.includes(uri[1]!)) return `spotify:${uri[1]}:${uri[2]}`
  const url = /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?([a-z]+)\/([A-Za-z0-9]{22})/.exec(value)
  if (url && KINDS.includes(url[1]!)) return `spotify:${url[1]}:${url[2]}`
  return null
}

/** Walk-out songs to pick from in one tap; IDs taken from Spotify's own playlist and artist pages */
export const SUGGESTED_SONGS = [
  { title: 'Eye of the Tiger', artist: 'Survivor', uri: 'spotify:track:2KH16WveTQWT6KOG9Rg6e2' },
  { title: 'Back In Black', artist: 'AC/DC', uri: 'spotify:track:08mG3Y1vljYA6bvDt4Wqkj' },
  { title: 'Lose Yourself', artist: 'Eminem', uri: 'spotify:track:1v7L65Lzy0j0vdpRjJewt1' },
  { title: 'We Will Rock You', artist: 'Queen', uri: 'spotify:track:2ELSVi4kwWOXgxiIC592tJ' },
  { title: 'Enter Sandman', artist: 'Metallica', uri: 'spotify:track:5BIMPccDwShpXq784RJlJp' },
  { title: 'Kickstart My Heart', artist: 'Mötley Crüe', uri: 'spotify:track:7GonnnalI2s19OCQO1J7Tf' },
  { title: 'POWER', artist: 'Kanye West', uri: 'spotify:track:2gZUPNdnz5Y45eiGxpHGSc' },
  { title: 'Ni**as In Paris', artist: 'JAY-Z & Kanye West', uri: 'spotify:track:4Li2WHPkuyCdtmokzW2007' },
  { title: 'Rock You Like A Hurricane', artist: 'Scorpions', uri: 'spotify:track:58XWGx7KNNkKneHdprcprX' },
  { title: 'Murder In My Mind', artist: 'Kordhell', uri: 'spotify:track:6qyS9qBy0mEk3qYaH8mPss' },
  { title: 'Remember the Name', artist: 'Fort Minor', uri: 'spotify:track:6ndmKwWqMozN2tcZqzCX4K' },
  { title: 'Beast Mode', artist: 'Spotify playlist', uri: DEFAULT_SOUNDTRACK },
]
