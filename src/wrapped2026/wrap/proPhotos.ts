import floodlightsUrl from '../brand/pro/floodlights.jpg'
import focusUrl from '../brand/pro/focus.jpg'
import resetUrl from '../brand/pro/reset.jpg'
import victoryUrl from '../brand/pro/victory.jpg'
import type { Photo } from './posters/kit'

/*
 * The AI photo pack: one photo of the athlete in, four floodlit "pro" shots out, made by OpenAI's
 * GPT image model through /api/pro-photo (the key stays on the server). The four shots are asked
 * for at once and arrive one by one, in about half a minute. Payment isn't wired up yet.
 *
 * Before that, the photo is checked for a face. A clear one is cropped and sent along with every shot,
 * so all four keep the same face; a small, blurred or hidden one means four shots that don't show the
 * face at all, rather than a face the AI made up.
 */

/** The styles, in the order the shots are shown; the ids are the ones /api/pro-photo knows */
export const PACK = {
  price: '€2.99',
  /** Makes per purchase: the pack, then three tries again (with the same photo or another) */
  makes: 4,
  styles: [
    { id: 'floodlights', name: 'Floodlights', url: floodlightsUrl },
    { id: 'victory', name: 'Victory', url: victoryUrl },
    { id: 'focus', name: 'Focus', url: focusUrl },
    { id: 'reset', name: 'The reset', url: resetUrl },
  ],
}

const MAKES_KEY = 'tw-pro-makes'

/** Makes left from the last purchase (kept on this device; the server caps a day's shots too) */
export function makesLeft(): number {
  try {
    return Math.max(0, Math.min(PACK.makes, Number(localStorage.getItem(MAKES_KEY)) || 0))
  } catch {
    return 0
  }
}

export function setMakesLeft(left: number) {
  try {
    localStorage.setItem(MAKES_KEY, String(left))
  } catch {
    // Private mode: the count lasts as long as the page
  }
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

async function post<T>(body: object): Promise<T> {
  const res = await fetch('/api/pro-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null
  if (!res.ok || !json) throw new Error(json?.error ?? 'Something went wrong. Try again.')
  return json
}

/** A face narrower than this (in the photo's own pixels) is too small to keep: the AI would be guessing */
const MIN_FACE_PX = 80

/** How the shots treat the face: kept from the photo, or kept out of frame */
export interface Look {
  showFace: boolean
  /** Why the face is kept out: it's small, unclear, or not in the photo */
  reason: 'clear' | 'small' | 'unclear' | 'hidden'
}

/** The face, cropped square with room for hair and chin, sharp enough to copy: up to 512px */
function faceCrop(photo: Photo, box: Box) {
  const [l, t, r, b] = [box[0] * photo.width, box[1] * photo.height, box[2] * photo.width, box[3] * photo.height]
  const side = Math.min(Math.max(r - l, b - t) * 1.8, photo.width, photo.height)
  const x = Math.min(Math.max((l + r) / 2 - side / 2, 0), photo.width - side)
  const y = Math.min(Math.max((t + b) / 2 - side * 0.55, 0), photo.height - side)
  const size = Math.min(512, Math.round(side))
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(photo, x, y, side, side, 0, 0, size, size)
  return canvas.toDataURL('image/jpeg', 0.92)
}

type Box = [number, number, number, number]

/** The photo, ready to send, and what the face check said about it */
export interface Prepared {
  upload: string
  look: Look
  /** The face close-up sent with every shot, when it's kept */
  face: string | null
  /** Where the face is, as fractions of the photo [left, top, right, bottom], when one was found */
  box: Box | null
}

/** Checks the face; if the check itself fails, the face stays out (never guessed) */
export async function prepare(photo: Photo): Promise<Prepared> {
  const upload = toUpload(photo)
  const hidden = (reason: Look['reason'], box: Box | null = null): Prepared => ({ upload, look: { showFace: false, reason }, face: null, box })
  try {
    const { face, box } = await post<{ face: 'clear' | 'unclear' | 'hidden'; box: Box | null }>({ photo: upload, inspect: true })
    if (face !== 'clear' || !box) return hidden(face === 'unclear' ? 'unclear' : 'hidden', box)
    if ((box[2] - box[0]) * photo.width < MIN_FACE_PX) return hidden('small', box)
    return { upload, look: { showFace: true, reason: 'clear' }, face: faceCrop(photo, box), box }
  } catch (error) {
    // Out of checks for today, and the like: that's an answer for the athlete, not a reason to guess
    if (/tomorrow|resting/i.test((error as Error).message)) throw error
    return hidden('hidden')
  }
}

/**
 * Makes the pack from a prepared photo. `onShot` gets each shot as it arrives (in whatever order they
 * finish). Resolves with the shots that worked; rejects only if none did, with a message to show.
 */
export async function createPack(prepared: Prepared, discipline: string, onShot: (shot: ProShot) => void): Promise<ProShot[]> {
  const { upload, face } = prepared
  let firstError = ''
  const shots = await Promise.all(
    PACK.styles.map(async (style) => {
      try {
        const { image } = await post<{ image?: string }>({ photo: upload, face, style: style.id, discipline })
        if (!image) throw new Error('Something went wrong. Try again.')
        const shot: ProShot = { id: style.id, name: style.name, photo: await toPhoto(image), url: image }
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
