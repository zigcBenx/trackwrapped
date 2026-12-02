import floodlightsUrl from '../brand/pro/floodlights.jpg'
import focusUrl from '../brand/pro/focus.jpg'
import resetUrl from '../brand/pro/reset.jpg'
import victoryUrl from '../brand/pro/victory.jpg'
import { drawCover, mono, type Photo } from './posters/kit'

/*
 * The AI photo pack, as a proof of concept: the offer, the wait, and the results, with no AI and no
 * payment behind it yet. The "results" are the athlete's own photo graded six ways, so the flow can
 * be tried end to end. Swap `createPack` for the real generation (upload, poll, download) later.
 */

export const PACK = {
  price: '€4.99',
  count: 6,
  /** What the pack can look like: real examples of the style */
  styles: [
    { name: 'Floodlights', url: floodlightsUrl },
    { name: 'Victory', url: victoryUrl },
    { name: 'Focus', url: focusUrl },
    { name: 'The reset', url: resetUrl },
  ],
}

/** What the wait says, one line after another */
export const MAKING_LINES = ['Switching on the floodlights…', 'Finding your angle…', 'Lacing your spikes…', 'Clearing the track…', 'Printing your pack…']

const PW = 720
const PH = 1280

function canvas() {
  const c = document.createElement('canvas')
  c.width = PW
  c.height = PH
  return c
}

/** A floodlight: a hot white core in a green-white halo */
function flare(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r)
  glow.addColorStop(0, 'rgba(255,255,255,0.95)')
  glow.addColorStop(0.06, 'rgba(235,255,225,0.7)')
  glow.addColorStop(0.3, 'rgba(160,255,110,0.18)')
  glow.addColorStop(1, 'rgba(125,255,30,0)')
  ctx.fillStyle = glow
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
  ctx.restore()
}

function darken(ctx: CanvasRenderingContext2D, amount: number) {
  ctx.fillStyle = `rgba(0,0,0,${Math.min(0.75, amount + 0.18)})`
  ctx.fillRect(0, 0, PW, PH)
  const v = ctx.createRadialGradient(PW / 2, PH * 0.45, PH * 0.15, PW / 2, PH * 0.45, PH * 0.75)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(1, 'rgba(0,0,0,0.85)')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, PW, PH)
}

function haze(ctx: CanvasRenderingContext2D, from: number, alpha: number) {
  const g = ctx.createLinearGradient(0, PH * from, 0, PH)
  g.addColorStop(0, 'rgba(200,220,200,0)')
  g.addColorStop(1, `rgba(200,220,200,${alpha})`)
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.fillStyle = g
  ctx.fillRect(0, 0, PW, PH)
  ctx.restore()
}

/** Neon light raking in from one side, as if from the stadium's LED boards */
function rim(ctx: CanvasRenderingContext2D, fromLeft: boolean) {
  const g = ctx.createLinearGradient(fromLeft ? 0 : PW, 0, fromLeft ? PW * 0.55 : PW * 0.45, 0)
  g.addColorStop(0, 'rgba(125,255,30,0.45)')
  g.addColorStop(1, 'rgba(125,255,30,0)')
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.fillStyle = g
  ctx.fillRect(0, 0, PW, PH)
  ctx.restore()
}

/** The six looks of the demo pack */
const LOOKS: Array<{ name: string; draw: (ctx: CanvasRenderingContext2D, photo: Photo) => void }> = [
  {
    name: 'Floodlights',
    draw(ctx, photo) {
      drawCover(ctx, mono(photo, 1.5), 0, 0, PW, PH, 0.3)
      darken(ctx, 0.35)
      flare(ctx, PW * 0.86, PH * 0.12, 420)
      flare(ctx, PW * 0.7, PH * 0.2, 260)
      haze(ctx, 0.55, 0.18)
    },
  },
  {
    name: 'Neon rim',
    draw(ctx, photo) {
      drawCover(ctx, photo, 0, 0, PW, PH, 0.3)
      ctx.globalAlpha = 0.75
      drawCover(ctx, mono(photo, 1.4), 0, 0, PW, PH, 0.3)
      ctx.globalAlpha = 1
      darken(ctx, 0.4)
      rim(ctx, true)
    },
  },
  {
    name: 'Victory',
    draw(ctx, photo) {
      drawCover(ctx, photo, 0, 0, PW, PH, 0.2, 1.3)
      ctx.globalAlpha = 0.55
      drawCover(ctx, mono(photo, 1.5), 0, 0, PW, PH, 0.2, 1.3)
      ctx.globalAlpha = 1
      darken(ctx, 0.3)
      flare(ctx, PW * 0.15, PH * 0.08, 380)
    },
  },
  {
    name: 'Night run',
    draw(ctx, photo) {
      ctx.save()
      ctx.translate(PW, 0)
      ctx.scale(-1, 1)
      drawCover(ctx, mono(photo, 1.6), 0, 0, PW, PH, 0.35)
      ctx.restore()
      darken(ctx, 0.45)
      flare(ctx, PW * 0.12, PH * 0.14, 400)
      rim(ctx, false)
    },
  },
  {
    name: 'Smoke',
    draw(ctx, photo) {
      drawCover(ctx, mono(photo, 1.3), 0, 0, PW, PH, 0.3)
      darken(ctx, 0.3)
      haze(ctx, 0.35, 0.32)
      flare(ctx, PW * 0.5, -PH * 0.02, 520)
    },
  },
  {
    name: 'Close-up',
    draw(ctx, photo) {
      drawCover(ctx, mono(photo, 1.45), 0, 0, PW, PH, 0.15, 1.6)
      darken(ctx, 0.3)
      rim(ctx, true)
      flare(ctx, PW * 0.92, PH * 0.06, 300)
    },
  },
]

export interface ProShot {
  name: string
  photo: Photo
  url: string
}

/** Make the (demo) pack from one photo of the athlete */
export async function createPack(photo: Photo): Promise<ProShot[]> {
  const shots: ProShot[] = []
  for (const look of LOOKS) {
    const c = canvas()
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, PW, PH)
    look.draw(ctx, photo)
    const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/jpeg', 0.85))
    shots.push({ name: look.name, photo: c, url: blob ? URL.createObjectURL(blob) : c.toDataURL('image/jpeg', 0.85) })
    // Let the progress animation breathe between looks
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return shots
}
