import floodlightsUrl from '../brand/pro/floodlights.jpg'
import focusUrl from '../brand/pro/focus.jpg'
import resetUrl from '../brand/pro/reset.jpg'
import victoryUrl from '../brand/pro/victory.jpg'
import type { Photo } from './posters/kit'

/*
 * The AI photo pack: one photo of the athlete in, four floodlit "pro" shots out, made by OpenAI's
 * GPT image model through /api/pro-photo (the key stays on the server). The four shots are asked
 * for at once and arrive one by one, in about half a minute. Payment isn't wired up yet.
 */

/** The styles, in the order the shots are shown; the ids are the ones /api/pro-photo knows */
export const PACK = {
  price: '€4.99',
  styles: [
    { id: 'floodlights', name: 'Floodlights', url: floodlightsUrl },
    { id: 'victory', name: 'Victory', url: victoryUrl },
    { id: 'focus', name: 'Focus', url: focusUrl },
    { id: 'reset', name: 'The reset', url: resetUrl },
  ],
}

/** What the wait says, one line after another (it takes about half a minute) */
export const MAKING_LINES = [
  'Switching on the floodlights…',
  'Finding your angle…',
  'Lacing your spikes…',
  'Clearing the track…',
  'Waiting for the wind to drop…',
  'Developing the film…',
]

export interface ProShot {
  id: string
  name: string
  photo: Photo
  url: string
}

/** The athlete's photo, small enough to send quickly: 1024px on the long side, JPEG */
function toUpload(photo: Photo) {
  const scale = Math.min(1, 1024 / Math.max(photo.width, photo.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(photo.width * scale)
  canvas.height = Math.round(photo.height * scale)
  canvas.getContext('2d')!.drawImage(photo, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.86)
}

async function toPhoto(url: string): Promise<Photo> {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  return canvas
}

/**
 * Makes the pack. `onShot` gets each shot as it arrives (in whatever order they finish).
 * Resolves with the shots that worked; rejects only if none did, with a message to show.
 */
export async function createPack(photo: Photo, discipline: string, onShot: (shot: ProShot) => void): Promise<ProShot[]> {
  const upload = toUpload(photo)
  let firstError = ''
  const shots = await Promise.all(
    PACK.styles.map(async (style) => {
      try {
        const res = await fetch('/api/pro-photo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photo: upload, style: style.id, discipline }),
        })
        const json = (await res.json().catch(() => null)) as { image?: string; error?: string } | null
        if (!res.ok || !json?.image) throw new Error(json?.error ?? 'Something went wrong. Try again.')
        const shot: ProShot = { id: style.id, name: style.name, photo: await toPhoto(json.image), url: json.image }
        onShot(shot)
        return shot
      } catch (error) {
        firstError ||= (error as Error).message
        return null
      }
    }),
  )
  const made = shots.filter((shot): shot is ProShot => shot !== null)
  if (!made.length) throw new Error(firstError || 'Something went wrong. Try again.')
  return made
}
