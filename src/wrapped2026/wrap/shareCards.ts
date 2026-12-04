import { NEON_CSS, setFont } from './draw'
import type { WrapStats } from './stats'
import { SEASON } from '../config/season'
import { drawTourShirt } from './tourShirt'
import { drawLogo } from '../brand/logo'
import { drawPresentedBy } from './partner'

/*
 * Instagram-story cards (1080x1920). Everything important sits between y=260 and y=1580:
 * Instagram covers the top ~250px with the progress bar and profile, the bottom ~340px with reply UI.
 * One classic card is left beside the photo posters: the tour shirt, every stop of the season.
 */

const W = 1080
const H = 1920
const SITE = 'trackwrapped.com'
const MUTED = 'rgba(255,255,255,0.75)'

function backdrop(ctx: CanvasRenderingContext2D, background: HTMLCanvasElement | null, darkness = 0.45) {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  if (background) {
    // Cover-fit the stadium frame
    const scale = Math.max(W / background.width, H / background.height)
    const w = background.width * scale
    const h = background.height * scale
    ctx.drawImage(background, (W - w) / 2, (H - h) / 2, w, h)
  }
  const shade = ctx.createLinearGradient(0, 0, 0, H)
  shade.addColorStop(0, 'rgba(0,0,0,0.88)')
  shade.addColorStop(0.45, `rgba(0,0,0,${darkness})`)
  shade.addColorStop(0.75, `rgba(0,0,0,${darkness * 0.6})`)
  shade.addColorStop(1, 'rgba(0,0,0,0.9)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, W, H)
}

function frame(ctx: CanvasRenderingContext2D, stats: WrapStats) {
  drawLogo(ctx, W / 2, 316, 51, { align: 'center' })
  ctx.textAlign = 'center'
  setFont(ctx, 700, 22, 10)
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.fillText(String(SEASON), W / 2, 372)
  setFont(ctx, 600, 32, 4, false)
  ctx.fillStyle = MUTED
  ctx.fillText(`${stats.athleteName}  ·  ${stats.discipline.toUpperCase()}`, W / 2, 1500)
  setFont(ctx, 700, 30, 6)
  ctx.fillStyle = NEON_CSS
  ctx.fillText(SITE.toUpperCase(), W / 2, 1555)
}

/** The season as a band's tour shirt over the darkened stadium */
export function renderTourCard(stats: WrapStats, background: HTMLCanvasElement | null) {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  backdrop(ctx, background, 0.82)
  frame(ctx, stats)
  drawTourShirt(ctx, stats, W / 2, 470)
  drawPresentedBy(ctx, W)
  return canvas
}

/** JPEG: several times faster to encode than PNG on phones (the glowing backgrounds compress badly as PNG) */
export function cardBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode card'))), 'image/jpeg', 0.92),
  )
}

/** Opens the native share sheet with the image (Instagram is one tap away); downloads it elsewhere */
export async function shareCard(blob: Blob, name: string, text: string) {
  const file = new File([blob], `${name}.jpg`, { type: 'image/jpeg' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text })
      return 'shared'
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return 'downloaded'
}

/** Every card in one share sheet (Instagram takes them as a run of story frames); downloads them elsewhere */
export async function shareCards(items: Array<{ blob: Blob; name: string }>, text: string) {
  const files = items.map(({ blob, name }) => new File([blob], `${name}.jpg`, { type: 'image/jpeg' }))
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files, text })
      return 'shared'
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled'
    }
  }
  for (const file of files) {
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    // Browsers drop rapid-fire downloads
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return 'downloaded'
}
